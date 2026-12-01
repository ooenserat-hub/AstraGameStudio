import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { GltfValidationEngine } from './gltf-validation-engine.mjs';

const MAX_MODEL_BYTES = 64 * 1024 * 1024;
const MAX_PREVIEW_VERTICES = 20000;
const MAX_PREVIEW_TRIANGLES = 30000;
const SUPPORTED = new Set(['.glb','.gltf','.obj','.stl']);

function safeCount(value) { return Number.isSafeInteger(value) && value >= 0 ? value : 0; }
function countLines(text, expression) { return text.split(/\r?\n/).filter(line => expression.test(line.trim())).length; }

function parseGltfDocument(document) {
  if (!document || typeof document !== 'object' || typeof document.asset?.version !== 'string') throw new Error('Invalid glTF document: asset.version is missing');
  const meshes = Array.isArray(document.meshes) ? document.meshes : [];
  const nodes = Array.isArray(document.nodes) ? document.nodes : [];
  const scenes = Array.isArray(document.scenes) ? document.scenes : [];
  const accessors = Array.isArray(document.accessors) ? document.accessors : [];
  let primitives = 0;
  for (const mesh of meshes) {
    if (!Array.isArray(mesh.primitives)) throw new Error('Invalid glTF mesh primitives');
    primitives += mesh.primitives.length;
  }
  const vertices = accessors.filter(item => item.type === 'VEC3' && item.componentType === 5126).reduce((sum, item) => sum + safeCount(item.count), 0);
  const indices = accessors.filter(item => item.type === 'SCALAR' && [5121,5123,5125].includes(item.componentType)).reduce((sum, item) => sum + safeCount(item.count), 0);
  return { format:'glTF 2.0 JSON', version:document.asset.version, generator:typeof document.asset.generator === 'string' ? document.asset.generator : null,
    meshCount:meshes.length,nodeCount:nodes.length,sceneCount:scenes.length,primitiveCount:primitives,vertexAccessorCount:vertices,indexAccessorCount:indices,
    materialCount:Array.isArray(document.materials)?document.materials.length:0,textureCount:Array.isArray(document.textures)?document.textures.length:0,
    animationCount:Array.isArray(document.animations)?document.animations.length:0,bufferCount:Array.isArray(document.buffers)?document.buffers.length:0,
    bounds:null,note:'Geometry preview supports embedded GLB binary buffers and self-contained GLTF base64 buffers; external buffers and scene transforms are not applied.' };
}
function readGlbChunks(buffer) {
  if(buffer.length<20||buffer.toString('ascii',0,4)!=='glTF')throw new Error('Invalid GLB header');
  const version=buffer.readUInt32LE(4),declaredLength=buffer.readUInt32LE(8);
  if(version!==2||declaredLength!==buffer.length)throw new Error('Unsupported or inconsistent GLB version/length');
  let offset=12,jsonChunk=null,binChunk=null;
  while(offset+8<=buffer.length){const length=buffer.readUInt32LE(offset),type=buffer.readUInt32LE(offset+4);offset+=8;
    if(length>buffer.length-offset)throw new Error('GLB chunk exceeds file boundary');
    if(type===0x4E4F534A&&jsonChunk===null)jsonChunk=buffer.toString('utf8',offset,offset+length).replace(/[\u0000\u0020]+$/g,'');
    if(type===0x004E4942&&binChunk===null)binChunk=buffer.subarray(offset,offset+length);
    offset+=length;}
  if(offset!==buffer.length||jsonChunk===null)throw new Error('GLB JSON chunk is missing or malformed');
  return{document:JSON.parse(jsonChunk),binary:binChunk};
}
function parseGlb(buffer) { return parseGltfDocument(readGlbChunks(buffer).document); }

const COMPONENT_BYTES=new Map([[5121,1],[5123,2],[5125,4],[5126,4]]);
const COMPONENT_READERS=new Map([[5121,'getUint8'],[5123,'getUint16'],[5125,'getUint32'],[5126,'getFloat32']]);
function decodeGltfMeshGeometry(document,buffers) {
  const views=document.bufferViews||[],accessors=document.accessors||[],meshes=document.meshes||[];
  const positions=[],indices=[];
  const readAccessor=(index,expectedType)=>{
    const a=accessors[index];if(!a||a.type!==expectedType||!Number.isSafeInteger(a.count)||a.count<0)throw new Error('glTF accessor is invalid or has an unexpected type');
    const view=views[a.bufferView];if(!view)throw new Error('Sparse or missing glTF buffer views are not supported');
    const bytes=COMPONENT_BYTES.get(a.componentType),reader=COMPONENT_READERS.get(a.componentType);
    if(!bytes||!reader||(expectedType==='VEC3'&&a.componentType!==5126)||(expectedType==='SCALAR'&&![5121,5123,5125].includes(a.componentType)))throw new Error('Unsupported glTF accessor component type');
    const components=expectedType==='VEC3'?3:1,elementBytes=bytes*components,stride=view.byteStride||elementBytes;
    if(stride<elementBytes||stride%bytes!==0)throw new Error('Invalid glTF buffer stride');
    const buffer=buffers[view.buffer||0];if(!buffer)throw new Error('glTF buffer data is unavailable');
    const viewStart=view.byteOffset||0,viewEnd=viewStart+view.byteLength,start=viewStart+(a.byteOffset||0),end=start+(a.count?((a.count-1)*stride+elementBytes):0);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(viewEnd)||start<viewStart||end>viewEnd||end>buffer.length)throw new Error('glTF accessor exceeds its buffer-view boundary');
    const data=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength),values=[];
    for(let i=0;i<a.count;i++){const base=start+i*stride,row=[];for(let c=0;c<components;c++)row.push(data[reader](base+c*bytes,true));values.push(...row);}
    return values;
  };
  for(const mesh of meshes)for(const primitive of mesh.primitives||[]){
    if(primitive.mode!==undefined&&primitive.mode!==4)throw new Error('Only glTF TRIANGLES primitives are currently supported');
    const positionAccessor=primitive.attributes?.POSITION;if(positionAccessor===undefined)continue;
    const localPositions=readAccessor(positionAccessor,'VEC3');
    const base=positions.length/3;positions.push(...localPositions);
    if(primitive.indices!==undefined){const localIndices=readAccessor(primitive.indices,'SCALAR');for(const value of localIndices)indices.push(base+value);}
    else for(let i=0;i<localPositions.length/3;i++)indices.push(base+i);
    if(positions.length/3>MAX_PREVIEW_VERTICES||indices.length/3>MAX_PREVIEW_TRIANGLES)throw new Error('glTF preview exceeds geometry limits');
  }
  if(!positions.length||!indices.length||indices.length%3!==0)throw new Error('glTF contains no complete supported triangle geometry');
  if(positions.some(value=>!Number.isFinite(value)))throw new Error('glTF position accessor contains non-finite values');
  if(indices.some(index=>!Number.isSafeInteger(index)||index<0||index>=positions.length/3))throw new Error('glTF primitive index is outside its vertex accessor');
  const vertices=[];for(let i=0;i<positions.length;i+=3)vertices.push([positions[i],positions[i+1],positions[i+2]]);
  const mins=[Infinity,Infinity,Infinity],maxs=[-Infinity,-Infinity,-Infinity];
  for(const v of vertices)for(let axis=0;axis<3;axis++){mins[axis]=Math.min(mins[axis],v[axis]);maxs[axis]=Math.max(maxs[axis],v[axis]);}
  const center=mins.map((v,i)=>(v+maxs[i])/2),scale=Math.max(...maxs.map((v,i)=>v-mins[i]),1e-9);
  return{positions:vertices.map(v=>v.map((n,i)=>(n-center[i])/scale)),indices,bounds:{min:mins,max:maxs,center,size:maxs.map((v,i)=>v-mins[i])},vertexCount:vertices.length,triangleCount:indices.length/3};
}

function decodeGltfGeometry(document,buffers) {
  const views=document.bufferViews||[],accessors=document.accessors||[],meshes=document.meshes||[];
  const readAccessor=(index,type)=>{
    const a=accessors[index],view=a&&views[a.bufferView];
    if(!a||a.type!==type||!Number.isSafeInteger(a.count)||a.count<0||!view)throw new Error('glTF accessor is invalid or unsupported');
    const bytes=COMPONENT_BYTES.get(a.componentType),reader=COMPONENT_READERS.get(a.componentType);
    if(!bytes||!reader||(type==='VEC3'&&a.componentType!==5126)||(type==='SCALAR'&&![5121,5123,5125].includes(a.componentType)))throw new Error('Unsupported glTF accessor component type');
    const components=type==='VEC3'?3:1,elementBytes=bytes*components,stride=view.byteStride||elementBytes;
    const buffer=buffers[view.buffer||0],viewStart=view.byteOffset||0,viewEnd=viewStart+view.byteLength,start=viewStart+(a.byteOffset||0);
    const end=start+(a.count?((a.count-1)*stride+elementBytes):0);
    if(!buffer||stride<elementBytes||stride%bytes||!Number.isSafeInteger(end)||start<viewStart||end>viewEnd||end>buffer.length)throw new Error('glTF accessor exceeds its buffer-view boundary');
    const data=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength),out=[];
    for(let i=0;i<a.count;i++)for(let c=0;c<components;c++)out.push(data[reader](start+i*stride+c*bytes,true));
    return out;
  };
  const meshData=meshes.map(mesh=>(mesh.primitives||[]).map(primitive=>{
    if(primitive.mode!==undefined&&primitive.mode!==4)throw new Error('Only glTF TRIANGLES primitives are currently supported');
    const accessor=primitive.attributes?.POSITION;if(accessor===undefined)return null;
    const flat=readAccessor(accessor,'VEC3'),vertices=[];
    for(let i=0;i<flat.length;i+=3){const v=flat.slice(i,i+3);if(v.some(n=>!Number.isFinite(n)))throw new Error('glTF position accessor contains non-finite values');vertices.push(v);}
    const local=primitive.indices===undefined?Array.from({length:vertices.length},(_,i)=>i):readAccessor(primitive.indices,'SCALAR');
    if(!local.length||local.length%3||local.some(i=>!Number.isSafeInteger(i)||i<0||i>=vertices.length))throw new Error('glTF primitive has invalid triangle indices');
    return{vertices,indices:local};
  }));
  const identity=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const multiply=(a,b)=>{const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;};
  const localMatrix=node=>{
    if(node.matrix!==undefined){if(!Array.isArray(node.matrix)||node.matrix.length!==16||node.matrix.some(v=>!Number.isFinite(v)))throw new Error('Invalid glTF node matrix');return node.matrix.slice();}
    const t=node.translation??[0,0,0],s=node.scale??[1,1,1],q=node.rotation??[0,0,0,1];
    if(t.length!==3||s.length!==3||q.length!==4||[...t,...s,...q].some(v=>!Number.isFinite(v)))throw new Error('Invalid glTF node TRS transform');
    const [x,y,z,w]=q,n=Math.hypot(x,y,z,w);if(n<1e-12)throw new Error('Invalid zero-length glTF node quaternion');
    const X=x/n,Y=y/n,Z=z/n,W=w/n;
    return [
      (1-2*(Y*Y+Z*Z))*s[0],(2*(X*Y+Z*W))*s[0],(2*(X*Z-Y*W))*s[0],0,
      (2*(X*Y-Z*W))*s[1],(1-2*(X*X+Z*Z))*s[1],(2*(Y*Z+X*W))*s[1],0,
      (2*(X*Z+Y*W))*s[2],(2*(Y*Z-X*W))*s[2],(1-2*(X*X+Y*Y))*s[2],0,
      t[0],t[1],t[2],1
    ];
  };
  const nodes=document.nodes||[],scenes=document.scenes||[];
  let instances=[];
  if(nodes.length){
    const sceneIndex=document.scene??0,scene=scenes[sceneIndex];
    if(scenes.length&&(!scene||!Array.isArray(scene.nodes)))throw new Error('glTF default scene is invalid');
    let roots=scene?scene.nodes:nodes.map((_,i)=>i).filter(i=>!nodes.some(n=>Array.isArray(n.children)&&n.children.includes(i)));
    const visit=(index,parent,ancestors)=>{
      if(!Number.isSafeInteger(index)||!nodes[index])throw new Error('glTF node reference is invalid');
      if(ancestors.has(index))throw new Error('glTF node hierarchy contains a cycle');
      if(instances.length>10000)throw new Error('glTF scene exceeds 10,000 node visits');
      const node=nodes[index],world=multiply(parent,localMatrix(node)),next=new Set(ancestors);next.add(index);
      if(node.mesh!==undefined){if(!Number.isSafeInteger(node.mesh)||!meshData[node.mesh])throw new Error('glTF node references an invalid mesh');instances.push({mesh:node.mesh,world});}
      for(const child of node.children||[])visit(child,world,next);
    };
    for(const root of roots)visit(root,identity(),new Set());
  }else instances=meshes.map((_,mesh)=>({mesh,world:identity()}));
  if(!instances.length&&meshes.length)instances=meshes.map((_,mesh)=>({mesh,world:identity()}));
  const positions=[],indices=[];
  for(const instance of instances)for(const primitive of meshData[instance.mesh]){
    if(!primitive)continue;
    const base=positions.length;
    for(const [x,y,z] of primitive.vertices){const m=instance.world,w=m[3]*x+m[7]*y+m[11]*z+m[15];if(!Number.isFinite(w)||Math.abs(w)<1e-12)throw new Error('glTF transform produced an invalid homogeneous coordinate');positions.push([(m[0]*x+m[4]*y+m[8]*z+m[12])/w,(m[1]*x+m[5]*y+m[9]*z+m[13])/w,(m[2]*x+m[6]*y+m[10]*z+m[14])/w]);}
    for(const i of primitive.indices)indices.push(base+i);
    if(positions.length>MAX_PREVIEW_VERTICES||indices.length/3>MAX_PREVIEW_TRIANGLES)throw new Error('glTF preview exceeds geometry limits');
  }
  if(!positions.length||!indices.length)throw new Error('glTF contains no complete supported triangle geometry');
  const mins=[Infinity,Infinity,Infinity],maxs=[-Infinity,-Infinity,-Infinity];
  for(const v of positions)for(let a=0;a<3;a++){mins[a]=Math.min(mins[a],v[a]);maxs[a]=Math.max(maxs[a],v[a]);}
  const center=mins.map((v,i)=>(v+maxs[i])/2),scale=Math.max(...maxs.map((v,i)=>v-mins[i]),1e-9);
  return{positions:positions.map(v=>v.map((n,i)=>(n-center[i])/scale)),indices,bounds:{min:mins,max:maxs,center,size:maxs.map((v,i)=>v-mins[i])},vertexCount:positions.length,triangleCount:indices.length/3};
}

function parseObj(text) {
  const vertices=countLines(text,/^v\s+/),faces=countLines(text,/^f\s+/),normals=countLines(text,/^vn\s+/),textureCoordinates=countLines(text,/^vt\s+/),groups=countLines(text,/^(g|o)\s+/);
  return {format:'Wavefront OBJ',vertexCount:vertices,faceCount:faces,normalCount:normals,textureCoordinateCount:textureCoordinates,groupOrObjectCount:groups,
    triangleEstimate:countObjTriangles(text),bounds:null,note:'Counts are parsed from OBJ records; polygon triangulation is estimated as n-2 per face.'};
}
function countObjTriangles(text){let total=0;for(const line of text.split(/\r?\n/)){const s=line.trim();if(!s.startsWith('f '))continue;const n=s.split(/\s+/).length-1;if(n>=3)total+=n-2;}return total;}
function parseStl(buffer) {
  if(buffer.length>=84){const count=buffer.readUInt32LE(80);if(84+count*50===buffer.length)return{format:'STL binary',triangleCount:count,vertexCount:count*3,bounds:null,note:'Binary STL counts only; geometry preview is not yet supported.'};}
  const text=buffer.toString('utf8');if(!/^\s*solid\b/i.test(text))throw new Error('Unrecognized STL encoding');
  const triangles=countLines(text,/^facet\s+normal\b/i),vertices=countLines(text,/^vertex\s+/i);
  if(!triangles&&!vertices)throw new Error('STL contains no readable facets');
  return{format:'STL ASCII',triangleCount:triangles,vertexCount:vertices,bounds:null,note:'ASCII STL counts only; geometry preview is not yet supported.'};
}

export class ModelAssetInspector {
  constructor({ gltfValidator = new GltfValidationEngine() } = {}) {
    this.gltfValidator = gltfValidator;
  }
  async #readSafe(projectDirectory,relativePath) {
    if(typeof relativePath!=='string'||!relativePath||path.isAbsolute(relativePath)||relativePath.includes('\\'))throw new Error('A safe project-relative model path is required');
    const root=await realpath(projectDirectory),target=path.resolve(root,relativePath),relative=path.relative(root,target);
    if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Object.assign(new Error('Model path escapes project directory'),{status:400});
    const info=await lstat(target);
    if(info.isSymbolicLink()||!info.isFile())throw Object.assign(new Error('Model must be a regular non-symbolic-link file'),{status:400});
    if(info.size>MAX_MODEL_BYTES)throw new Error('Model exceeds the 64 MiB inspection limit');
    const extension=path.extname(target).toLowerCase();if(!SUPPORTED.has(extension))throw Object.assign(new Error('Unsupported 3D model format'),{status:400});
    return{root,target,relative,info,extension,bytes:await readFile(target)};
  }
  async inspect(projectDirectory,relativePath) {
    const file=await this.#readSafe(projectDirectory,relativePath);let details;
    if(file.extension==='.glb')details=parseGlb(file.bytes);
    else if(file.extension==='.gltf')details=parseGltfDocument(JSON.parse(file.bytes.toString('utf8')));
    else if(file.extension==='.obj')details=parseObj(file.bytes.toString('utf8'));
    else details=parseStl(file.bytes);
    return{path:file.relative.split(path.sep).join('/'),sizeBytes:file.info.size,modifiedAt:file.info.mtime.toISOString(),...details};
  }
  async validateGltf(projectDirectory, relativePath) {
    const file = await this.#readSafe(projectDirectory, relativePath);
    if (!['.gltf', '.glb'].includes(file.extension)) {
      throw Object.assign(new Error('Khronos validation supports glTF and GLB files only'), { status: 400 });
    }

    let externalBytes = 0;
    let externalCount = 0;
    const externalResourceFunction = async uri => {
      if (typeof uri !== 'string' || !uri || uri.length > 2048) {
        throw new Error('External glTF resource URI is invalid or exceeds its limit');
      }
      let decoded;
      try { decoded = decodeURIComponent(uri); }
      catch { throw new Error('External glTF resource URI has invalid percent encoding'); }
      if (!decoded || decoded.includes('\\') || decoded.includes('\0') ||
          decoded.includes('?') || decoded.includes('#') || decoded.includes(':') ||
          decoded.startsWith('/') || path.isAbsolute(decoded)) {
        throw new Error('External glTF resource URI must be a safe project-relative path');
      }
      if (++externalCount > 64) throw new Error('glTF validation exceeds 64 external resources');
      const target = path.resolve(path.dirname(file.target), decoded);
      const relative = path.relative(file.root, target);
      if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
        throw new Error('External glTF resource escapes the project directory');
      }
      const info = await lstat(target);
      if (info.isSymbolicLink() || !info.isFile()) throw new Error('External glTF resource must be a regular non-symbolic-link file');
      if (info.size > MAX_MODEL_BYTES) throw new Error('External glTF resource exceeds the 64 MiB limit');
      const resolved = await realpath(target);
      const resolvedRelative = path.relative(file.root, resolved);
      if (!resolvedRelative || resolvedRelative === '..' || resolvedRelative.startsWith('..' + path.sep) || path.isAbsolute(resolvedRelative)) {
        throw new Error('External glTF resource resolves outside the project directory');
      }
      externalBytes += info.size;
      if (externalBytes > 128 * 1024 * 1024) throw new Error('glTF external resources exceed the 128 MiB aggregate limit');
      return new Uint8Array(await readFile(resolved));
    };

    const document = file.extension === '.glb'
      ? readGlbChunks(file.bytes).document
      : JSON.parse(file.bytes.toString('utf8'));
    const resourceCache = new Map();
    const loadExternalResource = async uri => {
      if (resourceCache.has(uri)) return resourceCache.get(uri);
      try {
        const bytes = await externalResourceFunction(uri);
        resourceCache.set(uri, bytes);
        return bytes;
      } catch (error) {
        throw Object.assign(new Error(error.message || 'External glTF resource validation failed'), { status: 400 });
      }
    };
    const externalUris = [
      ...(Array.isArray(document.buffers) ? document.buffers.map(item => item?.uri) : []),
      ...(Array.isArray(document.images) ? document.images.map(item => item?.uri) : []),
    ].filter(uri => typeof uri === 'string' && !uri.startsWith('data:'));
    for (const uri of new Set(externalUris)) await loadExternalResource(uri);

    const report = await this.gltfValidator.validate({
      bytes: file.bytes,
      uri: file.relative.split(path.sep).join('/'),
      format: file.extension === '.glb' ? 'glb' : 'gltf',
      externalResourceFunction: loadExternalResource,
    });
    return {
      path: file.relative.split(path.sep).join('/'),
      sizeBytes: file.info.size,
      modifiedAt: file.info.mtime.toISOString(),
      ...report,
      resourceLimits: { maxExternalFiles: 64, maxExternalFileBytes: MAX_MODEL_BYTES, maxAggregateExternalBytes: 128 * 1024 * 1024 },
      resourcesValidated: externalCount,
      externalResourceBytes: externalBytes,
    };
  }

  async previewGltf(projectDirectory,relativePath) {
    const file=await this.#readSafe(projectDirectory,relativePath);
    let document,buffers=[];
    if(file.extension==='.glb'){
      const parsed=readGlbChunks(file.bytes);document=parsed.document;
      const definitions=document.buffers||[];
      if(definitions.length>1)throw new Error('GLB preview currently supports one embedded binary buffer');
      if(definitions.length){if(!parsed.binary)throw new Error('GLB binary buffer chunk is missing');if(definitions[0].byteLength>parsed.binary.length)throw new Error('GLB binary buffer is shorter than declared');buffers=[parsed.binary];}
    }else if(file.extension==='.gltf'){
      document=JSON.parse(file.bytes.toString('utf8'));
      const definitions=document.buffers||[];
      if(definitions.length>1)throw new Error('glTF preview currently supports one embedded data-URI buffer');
      for(const definition of definitions){
        const uri=definition.uri||'',prefix='data:application/octet-stream;base64,';
        if(!uri.startsWith(prefix))throw new Error('External glTF buffers are not supported; embed the buffer as a base64 data URI');
        const encoded=uri.slice(prefix.length);if(!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw new Error('Invalid glTF base64 buffer URI');
        const decoded=Buffer.from(encoded,'base64');if(decoded.length<definition.byteLength)throw new Error('glTF data buffer is shorter than declared');buffers.push(decoded);
      }
    }else throw new Error('glTF preview requires a GLB or GLTF file');
    const geometry=decodeGltfGeometry(document,buffers);
    return{path:file.relative.split(path.sep).join('/'),format:file.extension==='.glb'?'GLB 2.0':'glTF 2.0',...geometry,
      note:'Preview decodes triangle positions and indices and applies the selected glTF scene node hierarchy (TRS or matrix) to mesh instances. Skins, morph targets, materials and textures are not applied.'};
  }
  async previewStl(projectDirectory,relativePath) {
    const file=await this.#readSafe(projectDirectory,relativePath);
    if(file.extension!=='.stl')throw new Error('STL preview requires an STL file');
    const vertices=[];
    const pushVertex=(x,y,z)=>{if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw new Error('STL contains a non-finite vertex');vertices.push([x,y,z]);if(vertices.length/3>MAX_PREVIEW_TRIANGLES)throw new Error('STL preview exceeds 30,000 triangles');};
    const buffer=file.bytes;
    const binary=buffer.length>=84&&84+buffer.readUInt32LE(80)*50===buffer.length;
    if(binary){
      const count=buffer.readUInt32LE(80);
      for(let i=0;i<count;i++){
        const offset=84+i*50;
        for(let v=0;v<3;v++){const base=offset+12+v*12;pushVertex(buffer.readFloatLE(base),buffer.readFloatLE(base+4),buffer.readFloatLE(base+8));}
      }
    }else{
      const text=buffer.toString('utf8');
      if(!/^\s*solid\b/i.test(text))throw new Error('Unrecognized STL encoding');
      const pattern=/^\s*vertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)\s*$/gim;let match,facetVertices=0;
      while((match=pattern.exec(text))!==null){pushVertex(Number(match[1]),Number(match[2]),Number(match[3]));facetVertices++;}
      if(facetVertices===0||facetVertices%3!==0)throw new Error('ASCII STL has incomplete facets');
    }
    if(!vertices.length)throw new Error('STL contains no triangle geometry');
    const mins=[Infinity,Infinity,Infinity],maxs=[-Infinity,-Infinity,-Infinity];
    for(const v of vertices)for(let axis=0;axis<3;axis++){mins[axis]=Math.min(mins[axis],v[axis]);maxs[axis]=Math.max(maxs[axis],v[axis]);}
    const center=mins.map((v,i)=>(v+maxs[i])/2),scale=Math.max(...maxs.map((v,i)=>v-mins[i]),1e-9);
    const positions=vertices.map(v=>v.map((n,i)=>(n-center[i])/scale));
    const indices=Array.from({length:vertices.length},(_,i)=>i);
    return{path:file.relative.split(path.sep).join('/'),format:binary?'STL binary':'STL ASCII',positions,indices,
      vertexCount:vertices.length,triangleCount:vertices.length/3,bounds:{min:mins,max:maxs,center,size:maxs.map((v,i)=>v-mins[i])}};
  }
  async previewObj(projectDirectory,relativePath) {
    const file=await this.#readSafe(projectDirectory,relativePath);
    if(file.extension!=='.obj')throw new Error('Interactive geometry preview currently supports OBJ files only');
    const text=file.bytes.toString('utf8');if(text.length>20*1024*1024)throw new Error('OBJ preview text exceeds the 20 MiB preview parsing limit');
    const vertices=[],triangles=[];
    for(const raw of text.split(/\r?\n/)){
      const line=raw.trim();if(!line||line.startsWith('#'))continue;
      if(line.startsWith('v ')){
        const parts=line.split(/\s+/).slice(1,4).map(Number);
        if(parts.length!==3||parts.some(v=>!Number.isFinite(v)))throw new Error('OBJ contains an invalid vertex');
        vertices.push(parts);if(vertices.length>MAX_PREVIEW_VERTICES)throw new Error('OBJ preview exceeds 20,000 vertices');
      }else if(line.startsWith('f ')){
        const refs=line.split(/\s+/).slice(1);
        if(refs.length<3)throw new Error('OBJ contains a face with fewer than three vertices');
        const face=refs.map(ref=>{const token=ref.split('/')[0];if(!/^-?\d+$/.test(token))throw new Error('OBJ face has an invalid vertex index');const rawIndex=Number(token);const index=rawIndex<0?vertices.length+rawIndex:rawIndex-1;if(index<0||index>=vertices.length)throw new Error('OBJ face references a missing vertex');return index;});
        for(let i=1;i<face.length-1;i++){triangles.push(face[0],face[i],face[i+1]);if(triangles.length/3>MAX_PREVIEW_TRIANGLES)throw new Error('OBJ preview exceeds 30,000 triangles');}
      }
    }
    if(!vertices.length||!triangles.length)throw new Error('OBJ has no renderable triangle geometry');
    const mins=[Infinity,Infinity,Infinity],maxs=[-Infinity,-Infinity,-Infinity];
    for(const v of vertices)for(let axis=0;axis<3;axis++){mins[axis]=Math.min(mins[axis],v[axis]);maxs[axis]=Math.max(maxs[axis],v[axis]);}
    const center=mins.map((v,i)=>(v+maxs[i])/2),scale=Math.max(...maxs.map((v,i)=>v-mins[i]),1e-9);
    const positions=vertices.map(v=>v.map((n,i)=>(n-center[i])/scale));
    return{path:file.relative.split(path.sep).join('/'),format:'Wavefront OBJ',vertexCount:vertices.length,triangleCount:triangles.length/3,
      positions,indices:triangles,bounds:{min:mins,max:maxs,center,size:maxs.map((v,i)=>v-mins[i])},limits:{maxVertices:MAX_PREVIEW_VERTICES,maxTriangles:MAX_PREVIEW_TRIANGLES}};
  }
}

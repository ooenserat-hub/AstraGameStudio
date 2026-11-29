# AI Game Developer

The AI Game Developer is a tool-using workflow, not only a conversational assistant.

## Agent responsibilities
- **Orchestrator**: decomposes requests, assigns work, tracks state, and enforces approvals.
- **Planning Agent**: turns goals into small verifiable tasks.
- **Code Agent**: proposes and edits code through scoped tools, then runs checks.
- **Scene Agent**: creates/edits scenes through editor APIs and validates object state.
- **Asset Agent**: manages references and metadata; respects provenance and licensing.
- **Test Agent**: runs unit, integration, and project validation tests.
- **Build Agent**: invokes supported packaging workflows and captures logs/artifacts.

## Safety and reliability
- Use least-privilege, project-scoped tools.
- Show planned file/scene changes before high-impact actions.
- Require approval for deletion, overwrites, publishing, purchases, or external uploads.
- Log tool inputs, outputs, and failures without storing secrets.
- Validate results with tests or engine-side inspection; report uncertainty explicitly.

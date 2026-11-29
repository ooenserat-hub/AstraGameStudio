# Architecture

## High-level layers
- **Host**: AstraLauncher and AstraEditor (future Windows applications).
- **Platform**: project system, workspace, editor framework, asset pipeline, plugin manager.
- **AI**: orchestrator plus planning, code, scene, asset, test, and build agents. Agents operate through permissioned tools and produce inspectable plans/results.
- **Engine adapter**: version-aware integration with an installed Unreal Engine toolchain; isolates engine APIs and build invocation.
- **SDK/Templates**: extension contracts and starter project definitions.

## Dependency direction
Host → Platform → Engine Adapter → installed Unreal toolchain. AI agents call Platform/Editor tools; they must not bypass validation or directly mutate arbitrary project files without an approved tool path.

## Initial implementation strategy
Start with repository/project metadata and a thin Windows host. Add an Unreal adapter only after selecting and validating an installed engine version. Avoid an Unreal fork until a demonstrated requirement cannot be met through plugins, editor scripting, or external tooling.

## Build environment
A real Unreal build requires a Windows machine with a compatible Unreal Engine installation, Visual Studio C++ workload, and Android SDK/NDK/JDK for Android targets. A phone/Termux environment or GitHub-hosted runner without Unreal installed is not a substitute.

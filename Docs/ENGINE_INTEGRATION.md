# Unreal Engine Integration Plan

AstraGameStudio will integrate with an installed Unreal Engine distribution. The first integration milestone is a proof project, not a custom engine fork.

## Required validation
- Record the exact Unreal Engine version and installation source.
- Confirm Windows, Visual Studio C++ toolchain, and project generation requirements.
- For Android, verify the engine-supported Android SDK, NDK, and JDK versions; prefer Unreal Turnkey where applicable.
- Build and launch a minimal Windows target before designing higher-level automation.
- Build an Android APK and install/test it on a real device before claiming Android support.

## Boundary
Keep engine-specific operations behind an adapter: discover installation, validate prerequisites, generate/open project, invoke build/package, collect logs, and report artifacts. Never assume that a successful command invocation means the packaged game works.

## Licensing
Review Epic's current Unreal Engine EULA and distribution requirements before redistributing editor-derived binaries, tools, or engine components. This document is not legal advice.

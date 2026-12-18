# ArkFramework

ArkFramework is a Windows x64 plugin host for Unity IL2CPP applications. It runs a local browser workbench, manages native plugins and exposes a versioned C API for sharing services.

The public build includes the host, core, SDK and test fixtures. You can build and test it without a game installation. Local battle execution and analytics require separately distributed components.

> Third-party tools may violate a game's terms of service. Use only in an environment where you have permission.

## Build and run

Open an x64 Visual Studio developer shell with MSVC, the Windows SDK, CMake 3.22+, Ninja, Node.js 22.12+ and npm. Run these commands from the repository root.

```powershell
cmake --preset daily
cmake --build --preset daily
.\build\msvc-daily\release\ArkFramework.exe --check
.\build\msvc-daily\release\ArkFramework.exe
```

Open **System** to check the installation and connection status. Closing the browser leaves the host in the Windows tray. Choose **Quit workbench** to stop it.

## Documentation

- [Workbench](docs/browser.md) — first launch, operations, records and local storage
- [Build and test](docs/build.md) — presets, integration prerequisites and packaging
- [Architecture](docs/architecture.md) — process boundaries, services and data flow
- [Plugin SDK](docs/plugin-sdk.md) — contracts, dependencies and safe reload
- [Connection troubleshooting](docs/status-broker.md) — session state and recovery
- [Privilege boundary](docs/broker-privileges.md) — authorization and broker lifetime

## License and credits

Framework modifications are licensed under [GPL-3.0-or-later](LICENSE). Plugins are licensed separately. Retain the third-party notices distributed with the application, including MinHook, Vue and cpp-httplib. [REFramework](https://github.com/praydog/REFramework) inspired the plugin lifecycle and frame callbacks.

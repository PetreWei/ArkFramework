#include "provider.h"
#include <windows.h>
#include <stdexcept>

namespace ark::web {
namespace {
class ProviderAdapter final : public OperationProvider {
public:
    HMODULE library{};
    ProviderApiV1 api{};
    ~ProviderAdapter() override {
        if (api.context && api.destroy) api.destroy(api.context);
        if (library) FreeLibrary(library);
    }
    unsigned version() const noexcept override { return api.version; }
    std::string read(Query op, const std::string& input = {}, unsigned offset = 0) {
        std::string result;
        auto sink = [](void* out, const char* data, size_t size) noexcept {
            try { static_cast<std::string*>(out)->assign(data, size); return true; }
            catch (...) { return false; }
        };
        if (!api.invoke(api.context, op, input.data(), input.size(), offset, &result, sink))
            throw std::runtime_error("Operation provider failed");
        return result;
    }
    std::string metadata() override { return read(Query::Metadata); }
    std::string slots() override { return read(Query::Slots); }
    std::string saveSquad(const std::string& input) override { return read(Query::Save, input); }
    std::string history(unsigned offset, const std::string& input) override { return read(Query::History, input, offset); }
    std::string status() override { return read(Query::Status); }
    std::string streamStatus(const std::string& base) override { return read(Query::Status,base); }
    std::string edit(const std::string& input) override { return read(Query::Edit, input); }
    std::string detail(const std::string& input) override { return read(Query::Detail, input); }
};
}

std::unique_ptr<OperationProvider> loadProvider(const std::filesystem::path& root) {
    wchar_t path[32768];
    auto n = GetModuleFileNameW(nullptr, path, 32768);
    if (!n || n >= 32768) throw std::runtime_error("Cannot resolve host path");
    const auto file = std::filesystem::path(path).parent_path() / "ArkWorkspace.dll";
    if (!std::filesystem::exists(file)) return {};
    auto provider = std::make_unique<ProviderAdapter>();
    provider->library = LoadLibraryExW(file.c_str(), nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32 | LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR);
    if (!provider->library) throw std::runtime_error("Cannot load operation provider");
    auto open = reinterpret_cast<OpenProvider>(GetProcAddress(provider->library, "ark_workspace_open_v1"));
    auto& api = provider->api;
    if (!open) throw IncompatibleProvider();
    if (!open(operation_protocol_version, root.c_str(), &api)) {
        if (api.version == operation_protocol_version) return {};
        throw IncompatibleProvider();
    }
    if (api.size != sizeof(api) || api.version != operation_protocol_version || !api.context || !api.destroy || !api.invoke)
        throw IncompatibleProvider();
    return provider;
}
}

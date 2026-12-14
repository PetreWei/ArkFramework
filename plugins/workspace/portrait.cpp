#include "resource_browser.h"
#include <windows.h>
#include <wincodec.h>

namespace ark::workspace {
namespace {
struct Apartment {
    HRESULT result = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    ~Apartment() { if (SUCCEEDED(result)) CoUninitialize(); }
};
template<class T> struct Object {
    T* value = nullptr;
    ~Object() { if (value) value->Release(); }
    T* operator->() const { return value; }
};
} // namespace

// The v1 desktop host does not expose its GPU device. Keep a bounded preview
// in ImGui RGBA order, without storing device handles across reloads.
bool Portrait::decode(std::vector<unsigned char>& png) {
    if (png.empty() || png.size() > 4 * 1024 * 1024) return false;
    Apartment com;
    if (FAILED(com.result) && com.result != RPC_E_CHANGED_MODE) return false;
    Object<IWICImagingFactory> factory;
    Object<IWICStream> stream;
    Object<IWICBitmapDecoder> decoder;
    Object<IWICBitmapFrameDecode> frame;
    Object<IWICBitmapScaler> scaled;
    Object<IWICFormatConverter> converted;
    UINT w = 0, h = 0;
    return SUCCEEDED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                                      IID_PPV_ARGS(&factory.value))) &&
        SUCCEEDED(factory->CreateStream(&stream.value)) &&
        SUCCEEDED(stream->InitializeFromMemory(png.data(), static_cast<DWORD>(png.size()))) &&
        SUCCEEDED(factory->CreateDecoder(GUID_ContainerFormatPng, nullptr, &decoder.value)) &&
        SUCCEEDED(decoder->Initialize(stream.value, WICDecodeMetadataCacheOnDemand)) &&
        SUCCEEDED(decoder->GetFrame(0, &frame.value)) &&
        SUCCEEDED(frame->GetSize(&w,&h)) && w && h && w <= 1024 && h <= 1024 &&
        SUCCEEDED(factory->CreateBitmapScaler(&scaled.value)) &&
        SUCCEEDED(scaled->Initialize(frame.value, side, side, WICBitmapInterpolationModeFant)) &&
        SUCCEEDED(factory->CreateFormatConverter(&converted.value)) &&
        SUCCEEDED(converted->Initialize(scaled.value, GUID_WICPixelFormat32bppRGBA,
            WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom)) &&
        SUCCEEDED(converted->CopyPixels(nullptr, side * 4, sizeof(rgba),
                                       reinterpret_cast<BYTE*>(rgba.data())));
}
} // namespace ark::workspace

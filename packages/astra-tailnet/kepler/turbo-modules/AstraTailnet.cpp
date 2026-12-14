#include <memory>
#include "AstraTailnet.h"

#include "astra_tailnet.h"

namespace astra {
AstraTailnet::AstraTailnet()
    : TM_API_NAMESPACE::KeplerTurboModule("AstraTailnet") {}

// The tunnel lives for the whole process, not this object: stopping is explicit.
AstraTailnet::~AstraTailnet() = default;

void AstraTailnet::aggregateMethods(
    TM_API_NAMESPACE::MethodAggregator<TM_API_NAMESPACE::KeplerTurboModule>&
        methodAggregator) const noexcept {
    methodAggregator.addMethod("start", 5, &AstraTailnet::start);
    methodAggregator.addMethod("status", 0, &AstraTailnet::status);
    methodAggregator.addMethod("setTarget", 1, &AstraTailnet::setTarget);
    methodAggregator.addMethod("hasRoute", 1, &AstraTailnet::hasRoute);
    methodAggregator.addMethod("signOut", 1, &AstraTailnet::signOut);
    methodAggregator.addMethod(
        "startServerSearch", 2, &AstraTailnet::startServerSearch);
    methodAggregator.addMethod(
        "serverSearchResult", 0, &AstraTailnet::serverSearchResult);
    methodAggregator.addMethod("stop", 0, &AstraTailnet::stop);
}

int32_t AstraTailnet::start(std::string stateDir,
                            std::string authKey,
                            std::string server,
                            std::string hostname,
                            int32_t listenPort) {
    if (listenPort <= 0 || listenPort > 65535) {
        return -1;
    }
    return astra_tailnet_start(stateDir.c_str(),
                               authKey.c_str(),
                               server.c_str(),
                               hostname.c_str(),
                               static_cast<uint16_t>(listenPort));
}

std::string AstraTailnet::status() {
    char buf[2048];
    int32_t n = astra_tailnet_status(buf, sizeof(buf));
    if (n < 0) {
        return "{\"state\":-1,\"error\":\"status too large\"}";
    }
    return std::string(buf, static_cast<size_t>(n));
}

int32_t AstraTailnet::setTarget(std::string server) {
    return astra_tailnet_set_target(server.c_str());
}

int32_t AstraTailnet::hasRoute(std::string host) {
    return astra_tailnet_has_route(host.c_str());
}

int32_t AstraTailnet::signOut(std::string stateDir) {
    return astra_tailnet_sign_out(stateDir.c_str());
}

int32_t AstraTailnet::startServerSearch(int32_t port, int32_t timeoutMs) {
    if (port <= 0 || port > 65535 || timeoutMs < 0) {
        return -1;
    }
    return astra_tailnet_start_server_search(static_cast<uint16_t>(port),
                                             static_cast<uint32_t>(timeoutMs));
}

// Empty while the search is running.
std::string AstraTailnet::serverSearchResult() {
    // The FFI writes exactly n bytes. Avoid zero-filling a large string
    // on every poll or retaining a search buffer after setup.
    constexpr size_t capacity = 64 * 1024;
    std::unique_ptr<char[]> buf(new char[capacity]);
    int32_t n = astra_tailnet_server_search_result(buf.get(), capacity);
    if (n == 0) return "";
    // No active search or an oversized result is terminal, not pending.
    if (n < 0 || static_cast<size_t>(n) > capacity) return "[]";
    return std::string(buf.get(), static_cast<size_t>(n));
}

bool AstraTailnet::stop() {
    astra_tailnet_stop();
    return true;
}
}

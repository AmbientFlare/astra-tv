#ifndef ASTRA_TAILNET_H
#define ASTRA_TAILNET_H

#include "Kepler/turbomodule/KeplerTurboModule.h"

#include <string>

#define TM_API_NAMESPACE com::amazon::kepler::turbomodule

namespace astra {
class AstraTailnet : public TM_API_NAMESPACE::KeplerTurboModule {
public:
    AstraTailnet();
    ~AstraTailnet() override;

    void aggregateMethods(
        TM_API_NAMESPACE::MethodAggregator<TM_API_NAMESPACE::KeplerTurboModule>&
            methodAggregator) const noexcept override;

    int32_t start(std::string stateDir,
                  std::string authKey,
                  std::string server,
                  std::string hostname,
                  int32_t listenPort);
    std::string status();
    int32_t setTarget(std::string server);
    int32_t hasRoute(std::string host);
    int32_t signOut(std::string stateDir);
    int32_t startServerSearch(int32_t port, int32_t timeoutMs);
    std::string serverSearchResult();
    bool stop();
};
}

#endif

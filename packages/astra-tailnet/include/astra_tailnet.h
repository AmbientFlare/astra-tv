// C interface of the Rust tailnet library (libastra_tailnet.a).
#ifndef ASTRA_TAILNET_FFI_H
#define ASTRA_TAILNET_FFI_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Join the tailnet and proxy 127.0.0.1:listen_port to `server` ("ip:port", or
// empty to set it later with astra_tailnet_set_target).
// auth_key may be NULL or empty to use the saved identity or the sign-in link.
// Returns 0 when started, -1 on bad arguments, -2 if already running.
int32_t astra_tailnet_start(const char* state_dir,
                            const char* auth_key,
                            const char* server,
                            const char* hostname,
                            uint16_t listen_port);

// Copy one line of status JSON into buf. Returns its length, or -1 if buf is too small.
int32_t astra_tailnet_status(char* buf, size_t len);

// Send new loopback connections to `server` ("ip:port", or "name:port" for a
// device on the tailnet). Returns 0, or -1 if it does not parse.
int32_t astra_tailnet_set_target(const char* server);

// For an IP: 1 if a tailnet device has an approved subnet route to it. For a
// name: 1 if a tailnet device has that name. 0 if not, -1 when the tunnel is
// not running or gave no answer within a quarter of a second.
int32_t astra_tailnet_has_route(const char* host);

// Start asking every tailnet device for a Jellyfin server on `port`, all at
// once, for at most timeout_ms, in the background. Returns at once: 0 started,
// -1 when the tunnel is not running, -2 if a search is already running.
int32_t astra_tailnet_start_server_search(uint16_t port, uint32_t timeout_ms);

// The last search's JSON: [{"address":"http://ip:port","id":"...","name":"..."}].
// Returns its length once finished, 0 while still running (writes nothing),
// -1 if no search was started, -2 if buf is too small.
int32_t astra_tailnet_server_search_result(char* buf, size_t len);

// Stop and delete the saved identity in state_dir, so the next start asks for
// a new sign-in. Returns 0, or -1 if it could not be deleted.
int32_t astra_tailnet_sign_out(const char* state_dir);

// Stop the proxy and leave the tailnet, keeping the saved identity.
void astra_tailnet_stop(void);

#ifdef __cplusplus
}
#endif

#endif

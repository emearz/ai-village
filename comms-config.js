// Fallback Grid Gateway URL (the deployed HTTPS Worker URL, no trailing
// slash). This is NOT a secret — it is just the gateway's address.
//
// The comms panel prefers the URL Edward enters in its unlock form, which
// is stored in localStorage (grid_gateway_url). This value is only used
// when localStorage has no URL saved, so Edward does not have to retype
// the address on a new device. The access key is never stored here; it is
// entered in the panel and kept in localStorage (grid_user_token) on
// Edward's device only.
window.GRID_GATEWAY_URL = 'https://grid-gateway.emearz.workers.dev';

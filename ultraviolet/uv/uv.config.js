/*global Ultraviolet*/
// nexus: ultraviolet lives in /ultraviolet/ - pages it proxies load from /ultraviolet/service/
self.__uv$config = {
    prefix: '/ultraviolet/service/',
    encodeUrl: Ultraviolet.codec.xor.encode,
    decodeUrl: Ultraviolet.codec.xor.decode,
    handler: '/ultraviolet/uv/uv.handler.js',
    client: '/ultraviolet/uv/uv.client.js',
    bundle: '/ultraviolet/uv/uv.bundle.js',
    config: '/ultraviolet/uv/uv.config.js',
    sw: '/ultraviolet/uv/uv.sw.js',
};

// nexus: the libcurl transport for ultraviolet (bare-mux loads this file and uses its default
// export). it's the same libcurl phosphur uses - settings > proxy > transport picks it.
// this libcurl takes and gives headers as lists of [name, value] pairs, while ultraviolet's
// bare-mux uses { name: value } objects, so the headers are turned around both ways here.
import "/scramjet/vendor/transports/libcurl.js";

const Libcurl = globalThis.LibcurlTransport.LibcurlClient;

function pairs(headers) {
   if (!headers) return [];
   if (Array.isArray(headers)) return headers;
   if (typeof headers.entries === "function" && typeof headers.forEach === "function") return Array.from(headers.entries());
   const out = [];
   Object.keys(headers).forEach(function (name) {
      [].concat(headers[name]).forEach(function (value) {
         if (value != null) out.push([name, String(value)]);
      });
   });
   return out;
}

function object(headers) {
   const out = {};
   pairs(headers).forEach(function (pair) {
      const name = pair[0];
      out[name] = name in out ? [].concat(out[name], pair[1]) : pair[1];
   });
   return out;
}

export default class LibcurlForUltraviolet extends Libcurl {
   async request(remote, method, body, headers, signal) {
      const res = await super.request(remote, method, body, pairs(headers), signal);
      res.headers = object(res.headers);
      return res;
   }

   connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
      return super.connect(url, protocols, pairs(requestHeaders), onopen, onmessage, onclose, onerror);
   }
}

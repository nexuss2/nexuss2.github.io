// nexus: the epoxy transport for phosphur (settings > proxy > transport > epoxy). it's the same
// epoxy ultraviolet uses. phosphur gives and wants headers as lists of [name, value] pairs, and
// epoxy uses { name: value } objects, so the headers are turned around both ways here.
import Epoxy from "/ultraviolet/epoxy/index.mjs";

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

// what epoxy sends: one value per name (repeated names joined, like browsers do)
function object(headers) {
   const out = {};
   pairs(headers).forEach(function (pair) {
      const name = pair[0];
      out[name] = name in out ? out[name] + ", " + pair[1] : String(pair[1]);
   });
   return out;
}

export default class EpoxyForPhosphur extends Epoxy {
   async request(remote, method, body, headers, signal) {
      const res = await super.request(remote, method, body, object(headers), signal);
      res.headers = pairs(res.headers);
      return res;
   }

   connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
      return super.connect(url, protocols, object(requestHeaders), onopen, onmessage, onclose, onerror);
   }
}

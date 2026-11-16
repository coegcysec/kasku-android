(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __esm = (fn, res, err) => function __init() {
    if (err) throw err[0];
    try {
      return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
    } catch (e) {
      throw err = [e], e;
    }
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // node_modules/@capacitor/core/dist/index.js
  var ExceptionCode, CapacitorException, getPlatformId, createCapacitor, initCapacitorGlobal, Capacitor, registerPlugin, WebPlugin, encode, decode, CapacitorCookiesPluginWeb, CapacitorCookies, readBlobAsBase64, normalizeHttpHeaders, buildUrlParams, buildRequestInit, CapacitorHttpPluginWeb, CapacitorHttp, SystemBarsStyle, SystemBarType, SystemBarsPluginWeb, SystemBars;
  var init_dist = __esm({
    "node_modules/@capacitor/core/dist/index.js"() {
      (function(ExceptionCode2) {
        ExceptionCode2["Unimplemented"] = "UNIMPLEMENTED";
        ExceptionCode2["Unavailable"] = "UNAVAILABLE";
      })(ExceptionCode || (ExceptionCode = {}));
      CapacitorException = class extends Error {
        constructor(message, code, data) {
          super(message);
          this.message = message;
          this.code = code;
          this.data = data;
        }
      };
      getPlatformId = (win) => {
        var _a, _b;
        if (win === null || win === void 0 ? void 0 : win.androidBridge) {
          return "android";
        } else if ((_b = (_a = win === null || win === void 0 ? void 0 : win.webkit) === null || _a === void 0 ? void 0 : _a.messageHandlers) === null || _b === void 0 ? void 0 : _b.bridge) {
          return "ios";
        } else {
          return "web";
        }
      };
      createCapacitor = (win) => {
        const capCustomPlatform = win.CapacitorCustomPlatform || null;
        const cap = win.Capacitor || {};
        const Plugins = cap.Plugins = cap.Plugins || {};
        const getPlatform = () => {
          return capCustomPlatform !== null ? capCustomPlatform.name : getPlatformId(win);
        };
        const isNativePlatform = () => getPlatform() !== "web";
        const isPluginAvailable = (pluginName) => {
          const plugin = registeredPlugins.get(pluginName);
          if (plugin === null || plugin === void 0 ? void 0 : plugin.platforms.has(getPlatform())) {
            return true;
          }
          if (getPluginHeader(pluginName)) {
            return true;
          }
          return false;
        };
        const getPluginHeader = (pluginName) => {
          var _a;
          return (_a = cap.PluginHeaders) === null || _a === void 0 ? void 0 : _a.find((h) => h.name === pluginName);
        };
        const handleError = (err) => win.console.error(err);
        const registeredPlugins = /* @__PURE__ */ new Map();
        const registerPlugin2 = (pluginName, jsImplementations = {}) => {
          const registeredPlugin = registeredPlugins.get(pluginName);
          if (registeredPlugin) {
            console.warn(`Capacitor plugin "${pluginName}" already registered. Cannot register plugins twice.`);
            return registeredPlugin.proxy;
          }
          const platform = getPlatform();
          const pluginHeader = getPluginHeader(pluginName);
          let jsImplementation;
          const loadPluginImplementation = async () => {
            if (!jsImplementation && platform in jsImplementations) {
              jsImplementation = typeof jsImplementations[platform] === "function" ? jsImplementation = await jsImplementations[platform]() : jsImplementation = jsImplementations[platform];
            } else if (capCustomPlatform !== null && !jsImplementation && "web" in jsImplementations) {
              jsImplementation = typeof jsImplementations["web"] === "function" ? jsImplementation = await jsImplementations["web"]() : jsImplementation = jsImplementations["web"];
            }
            return jsImplementation;
          };
          const createPluginMethod = (impl, prop) => {
            var _a, _b;
            if (pluginHeader) {
              const methodHeader = pluginHeader === null || pluginHeader === void 0 ? void 0 : pluginHeader.methods.find((m) => prop === m.name);
              if (methodHeader) {
                if (methodHeader.rtype === "promise") {
                  return (options) => cap.nativePromise(pluginName, prop.toString(), options);
                } else {
                  return (options, callback) => cap.nativeCallback(pluginName, prop.toString(), options, callback);
                }
              } else if (impl) {
                return (_a = impl[prop]) === null || _a === void 0 ? void 0 : _a.bind(impl);
              }
            } else if (impl) {
              return (_b = impl[prop]) === null || _b === void 0 ? void 0 : _b.bind(impl);
            } else {
              throw new CapacitorException(`"${pluginName}" plugin is not implemented on ${platform}`, ExceptionCode.Unimplemented);
            }
          };
          const createPluginMethodWrapper = (prop) => {
            let remove;
            const wrapper = (...args) => {
              const p = loadPluginImplementation().then((impl) => {
                const fn = createPluginMethod(impl, prop);
                if (fn) {
                  const p2 = fn(...args);
                  remove = p2 === null || p2 === void 0 ? void 0 : p2.remove;
                  return p2;
                } else {
                  throw new CapacitorException(`"${pluginName}.${prop}()" is not implemented on ${platform}`, ExceptionCode.Unimplemented);
                }
              });
              if (prop === "addListener") {
                p.remove = async () => remove();
              }
              return p;
            };
            wrapper.toString = () => `${prop.toString()}() { [capacitor code] }`;
            Object.defineProperty(wrapper, "name", {
              value: prop,
              writable: false,
              configurable: false
            });
            return wrapper;
          };
          const addListener = createPluginMethodWrapper("addListener");
          const removeListener = createPluginMethodWrapper("removeListener");
          const addListenerNative = (eventName, callback) => {
            const call = addListener({ eventName }, callback).then((callbackId) => callbackId);
            const remove = async () => {
              const callbackId = await call;
              await removeListener({
                eventName,
                callbackId
              });
            };
            const p = new Promise((resolve) => call.then(() => resolve({ remove })));
            p.remove = async () => {
              console.warn(`Using addListener() without 'await' is deprecated.`);
              await remove();
            };
            return p;
          };
          const proxy = new Proxy({}, {
            get(_, prop) {
              switch (prop) {
                // https://github.com/facebook/react/issues/20030
                case "$$typeof":
                  return void 0;
                case "toJSON":
                  return () => ({});
                case "addListener":
                  return pluginHeader ? addListenerNative : addListener;
                case "removeListener":
                  return removeListener;
                default:
                  return createPluginMethodWrapper(prop);
              }
            }
          });
          Plugins[pluginName] = proxy;
          registeredPlugins.set(pluginName, {
            name: pluginName,
            proxy,
            platforms: /* @__PURE__ */ new Set([...Object.keys(jsImplementations), ...pluginHeader ? [platform] : []])
          });
          return proxy;
        };
        if (!cap.convertFileSrc) {
          cap.convertFileSrc = (filePath) => filePath;
        }
        cap.getPlatform = getPlatform;
        cap.handleError = handleError;
        cap.isNativePlatform = isNativePlatform;
        cap.isPluginAvailable = isPluginAvailable;
        cap.registerPlugin = registerPlugin2;
        cap.Exception = CapacitorException;
        cap.DEBUG = !!cap.DEBUG;
        cap.isLoggingEnabled = !!cap.isLoggingEnabled;
        return cap;
      };
      initCapacitorGlobal = (win) => win.Capacitor = createCapacitor(win);
      Capacitor = /* @__PURE__ */ initCapacitorGlobal(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {});
      registerPlugin = Capacitor.registerPlugin;
      WebPlugin = class {
        constructor() {
          this.listeners = {};
          this.retainedEventArguments = {};
          this.windowListeners = {};
        }
        addListener(eventName, listenerFunc) {
          let firstListener = false;
          const listeners = this.listeners[eventName];
          if (!listeners) {
            this.listeners[eventName] = [];
            firstListener = true;
          }
          this.listeners[eventName].push(listenerFunc);
          const windowListener = this.windowListeners[eventName];
          if (windowListener && !windowListener.registered) {
            this.addWindowListener(windowListener);
          }
          if (firstListener) {
            this.sendRetainedArgumentsForEvent(eventName);
          }
          const remove = async () => this.removeListener(eventName, listenerFunc);
          const p = Promise.resolve({ remove });
          return p;
        }
        async removeAllListeners() {
          this.listeners = {};
          for (const listener in this.windowListeners) {
            this.removeWindowListener(this.windowListeners[listener]);
          }
          this.windowListeners = {};
        }
        notifyListeners(eventName, data, retainUntilConsumed) {
          const listeners = this.listeners[eventName];
          if (!listeners) {
            if (retainUntilConsumed) {
              let args = this.retainedEventArguments[eventName];
              if (!args) {
                args = [];
              }
              args.push(data);
              this.retainedEventArguments[eventName] = args;
            }
            return;
          }
          listeners.forEach((listener) => listener(data));
        }
        hasListeners(eventName) {
          var _a;
          return !!((_a = this.listeners[eventName]) === null || _a === void 0 ? void 0 : _a.length);
        }
        registerWindowListener(windowEventName, pluginEventName) {
          this.windowListeners[pluginEventName] = {
            registered: false,
            windowEventName,
            pluginEventName,
            handler: (event) => {
              this.notifyListeners(pluginEventName, event);
            }
          };
        }
        unimplemented(msg = "not implemented") {
          return new Capacitor.Exception(msg, ExceptionCode.Unimplemented);
        }
        unavailable(msg = "not available") {
          return new Capacitor.Exception(msg, ExceptionCode.Unavailable);
        }
        async removeListener(eventName, listenerFunc) {
          const listeners = this.listeners[eventName];
          if (!listeners) {
            return;
          }
          const index = listeners.indexOf(listenerFunc);
          if (index !== -1) {
            this.listeners[eventName].splice(index, 1);
          }
          if (!this.listeners[eventName].length) {
            this.removeWindowListener(this.windowListeners[eventName]);
          }
        }
        addWindowListener(handle) {
          window.addEventListener(handle.windowEventName, handle.handler);
          handle.registered = true;
        }
        removeWindowListener(handle) {
          if (!handle) {
            return;
          }
          window.removeEventListener(handle.windowEventName, handle.handler);
          handle.registered = false;
        }
        sendRetainedArgumentsForEvent(eventName) {
          const args = this.retainedEventArguments[eventName];
          if (!args) {
            return;
          }
          delete this.retainedEventArguments[eventName];
          args.forEach((arg) => {
            this.notifyListeners(eventName, arg);
          });
        }
      };
      encode = (str) => encodeURIComponent(str).replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent).replace(/[()]/g, escape);
      decode = (str) => str.replace(/(%[\dA-F]{2})+/gi, decodeURIComponent);
      CapacitorCookiesPluginWeb = class extends WebPlugin {
        async getCookies() {
          const cookies = document.cookie;
          const cookieMap = {};
          cookies.split(";").forEach((cookie) => {
            if (cookie.length <= 0)
              return;
            let [key, value] = cookie.replace(/=/, "CAP_COOKIE").split("CAP_COOKIE");
            key = decode(key).trim();
            value = decode(value).trim();
            cookieMap[key] = value;
          });
          return cookieMap;
        }
        async setCookie(options) {
          try {
            const encodedKey = encode(options.key);
            const encodedValue = encode(options.value);
            const expires = options.expires ? `; expires=${options.expires.replace("expires=", "")}` : "";
            const path = (options.path || "/").replace("path=", "");
            const domain = options.url != null && options.url.length > 0 ? `domain=${options.url}` : "";
            document.cookie = `${encodedKey}=${encodedValue || ""}${expires}; path=${path}; ${domain};`;
          } catch (error) {
            return Promise.reject(error);
          }
        }
        async deleteCookie(options) {
          try {
            document.cookie = `${options.key}=; Max-Age=0`;
          } catch (error) {
            return Promise.reject(error);
          }
        }
        async clearCookies() {
          try {
            const cookies = document.cookie.split(";") || [];
            for (const cookie of cookies) {
              document.cookie = cookie.replace(/^ +/, "").replace(/=.*/, `=;expires=${(/* @__PURE__ */ new Date()).toUTCString()};path=/`);
            }
          } catch (error) {
            return Promise.reject(error);
          }
        }
        async clearAllCookies() {
          try {
            await this.clearCookies();
          } catch (error) {
            return Promise.reject(error);
          }
        }
      };
      CapacitorCookies = registerPlugin("CapacitorCookies", {
        web: () => new CapacitorCookiesPluginWeb()
      });
      readBlobAsBase64 = async (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const base64String = reader.result;
          resolve(base64String.indexOf(",") >= 0 ? base64String.split(",")[1] : base64String);
        };
        reader.onerror = (error) => reject(error);
        reader.readAsDataURL(blob);
      });
      normalizeHttpHeaders = (headers = {}) => {
        const originalKeys = Object.keys(headers);
        const loweredKeys = Object.keys(headers).map((k) => k.toLocaleLowerCase());
        const normalized = loweredKeys.reduce((acc, key, index) => {
          acc[key] = headers[originalKeys[index]];
          return acc;
        }, {});
        return normalized;
      };
      buildUrlParams = (params, shouldEncode = true) => {
        if (!params)
          return null;
        const output = Object.entries(params).reduce((accumulator, entry) => {
          const [key, value] = entry;
          let encodedValue;
          let item;
          if (Array.isArray(value)) {
            item = "";
            value.forEach((str) => {
              encodedValue = shouldEncode ? encodeURIComponent(str) : str;
              item += `${key}=${encodedValue}&`;
            });
            item.slice(0, -1);
          } else {
            encodedValue = shouldEncode ? encodeURIComponent(value) : value;
            item = `${key}=${encodedValue}`;
          }
          return `${accumulator}&${item}`;
        }, "");
        return output.substr(1);
      };
      buildRequestInit = (options, extra = {}) => {
        const output = Object.assign({ method: options.method || "GET", headers: options.headers }, extra);
        const headers = normalizeHttpHeaders(options.headers);
        const type = headers["content-type"] || "";
        if (typeof options.data === "string") {
          output.body = options.data;
        } else if (type.includes("application/x-www-form-urlencoded")) {
          const params = new URLSearchParams();
          for (const [key, value] of Object.entries(options.data || {})) {
            params.set(key, value);
          }
          output.body = params.toString();
        } else if (type.includes("multipart/form-data") || options.data instanceof FormData) {
          const form = new FormData();
          if (options.data instanceof FormData) {
            options.data.forEach((value, key) => {
              form.append(key, value);
            });
          } else {
            for (const key of Object.keys(options.data)) {
              form.append(key, options.data[key]);
            }
          }
          output.body = form;
          const headers2 = new Headers(output.headers);
          headers2.delete("content-type");
          output.headers = headers2;
        } else if (type.includes("application/json") || typeof options.data === "object") {
          output.body = JSON.stringify(options.data);
        }
        return output;
      };
      CapacitorHttpPluginWeb = class extends WebPlugin {
        /**
         * Perform an Http request given a set of options
         * @param options Options to build the HTTP request
         */
        async request(options) {
          const requestInit = buildRequestInit(options, options.webFetchExtra);
          const urlParams = buildUrlParams(options.params, options.shouldEncodeUrlParams);
          const url = urlParams ? `${options.url}?${urlParams}` : options.url;
          const response = await fetch(url, requestInit);
          const contentType = response.headers.get("content-type") || "";
          let { responseType = "text" } = response.ok ? options : {};
          if (contentType.includes("application/json")) {
            responseType = "json";
          }
          let data;
          let blob;
          switch (responseType) {
            case "arraybuffer":
            case "blob":
              blob = await response.blob();
              data = await readBlobAsBase64(blob);
              break;
            case "json":
              data = await response.json();
              break;
            case "document":
            case "text":
            default:
              data = await response.text();
          }
          const headers = {};
          response.headers.forEach((value, key) => {
            headers[key] = value;
          });
          return {
            data,
            headers,
            status: response.status,
            url: response.url
          };
        }
        /**
         * Perform an Http GET request given a set of options
         * @param options Options to build the HTTP request
         */
        async get(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "GET" }));
        }
        /**
         * Perform an Http POST request given a set of options
         * @param options Options to build the HTTP request
         */
        async post(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "POST" }));
        }
        /**
         * Perform an Http PUT request given a set of options
         * @param options Options to build the HTTP request
         */
        async put(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "PUT" }));
        }
        /**
         * Perform an Http PATCH request given a set of options
         * @param options Options to build the HTTP request
         */
        async patch(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "PATCH" }));
        }
        /**
         * Perform an Http DELETE request given a set of options
         * @param options Options to build the HTTP request
         */
        async delete(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "DELETE" }));
        }
      };
      CapacitorHttp = registerPlugin("CapacitorHttp", {
        web: () => new CapacitorHttpPluginWeb()
      });
      (function(SystemBarsStyle2) {
        SystemBarsStyle2["Dark"] = "DARK";
        SystemBarsStyle2["Light"] = "LIGHT";
        SystemBarsStyle2["Default"] = "DEFAULT";
      })(SystemBarsStyle || (SystemBarsStyle = {}));
      (function(SystemBarType2) {
        SystemBarType2["StatusBar"] = "StatusBar";
        SystemBarType2["NavigationBar"] = "NavigationBar";
      })(SystemBarType || (SystemBarType = {}));
      SystemBarsPluginWeb = class extends WebPlugin {
        async setStyle() {
          this.unavailable("not available for web");
        }
        async setAnimation() {
          this.unavailable("not available for web");
        }
        async show() {
          this.unavailable("not available for web");
        }
        async hide() {
          this.unavailable("not available for web");
        }
      };
      SystemBars = registerPlugin("SystemBars", {
        web: () => new SystemBarsPluginWeb()
      });
    }
  });

  // node_modules/@capgo/capacitor-nfc/dist/esm/web.js
  var web_exports = {};
  __export(web_exports, {
    CapacitorNfcWeb: () => CapacitorNfcWeb
  });
  var CapacitorNfcWeb;
  var init_web = __esm({
    "node_modules/@capgo/capacitor-nfc/dist/esm/web.js"() {
      init_dist();
      CapacitorNfcWeb = class extends WebPlugin {
        unsupported(method) {
          throw this.unimplemented(`CapacitorNfc.${method} is not available in a browser environment.`);
        }
        async startScanning(_options) {
          this.unsupported("startScanning");
        }
        async stopScanning() {
          this.unsupported("stopScanning");
        }
        async write(_options) {
          this.unsupported("write");
        }
        async erase() {
          this.unsupported("erase");
        }
        async makeReadOnly() {
          this.unsupported("makeReadOnly");
        }
        async transceive(_options) {
          this.unsupported("transceive");
        }
        async share(_options) {
          this.unsupported("share");
        }
        async unshare() {
          this.unsupported("unshare");
        }
        async getStatus() {
          return { status: "NO_NFC" };
        }
        async showSettings() {
          this.unsupported("showSettings");
        }
        async getPluginVersion() {
          return { version: "0.0.0-web" };
        }
        async isSupported() {
          return { supported: false };
        }
        async addListener(eventName, _listenerFunc) {
          this.unsupported(`addListener(${eventName})`);
        }
      };
    }
  });

  // scripts/nfc-emoney-entry.js
  init_dist();

  // node_modules/@capgo/capacitor-nfc/dist/esm/index.js
  init_dist();
  var CapacitorNfc = registerPlugin("CapacitorNfc", {
    web: () => Promise.resolve().then(() => (init_web(), web_exports)).then((m) => new m.CapacitorNfcWeb())
  });

  // scripts/nfc-emoney-entry.js
  var NFC_BRANDS = [
    { key: "mandiri", label: "Mandiri e-money" },
    { key: "flazz", label: "BCA Flazz" },
    { key: "tapcash", label: "BNI TapCash" },
    { key: "brizzi", label: "BRI Brizzi" },
    { key: "unknown", label: "Tidak diketahui" }
  ];
  var PUBLIC_PROBES = [
    { label: "Mandiri e-money (demo OSS: agusibrahim/emoney_reader_demo)", brand: "mandiri", aidHex: "00A4040008000000000000000001", readBalanceCmdHex: "00B500000A", balanceEncoding: "bcd_le_4", source: "https://github.com/agusibrahim/emoney_reader_demo" },
    { label: "BNI TapCash (AID Proxmark3 aidlist)", brand: "tapcash", aidHex: "00A4040007A000424E49100001", source: "https://github.com/RfidResearchGroup/proxmark3/blob/master/client/resources/aidlist.json" },
    { label: "BNI TapCash alt (AID Proxmark3 aidlist)", brand: "tapcash", aidHex: "00A4040007A000424E49999999", source: "https://github.com/RfidResearchGroup/proxmark3/blob/master/client/resources/aidlist.json" }
  ];
  function bytesToHex(bytes) {
    if (!Array.isArray(bytes)) return typeof bytes === "string" ? bytes : "";
    return bytes.map((b) => Number(b & 255).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  function maskUid(uidHex) {
    const s = String(uidHex || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
    if (!s) return "(tidak tersedia)";
    const bytes = s.match(/.{1,2}/g) || [];
    if (bytes.length <= 4) return "\u2022\u2022\u2022\u2022" + bytes.slice(-2).join("");
    return bytes.slice(0, 2).join("") + "\u2026" + bytes.slice(-2).join("");
  }
  function normalizeTag(event) {
    const tag = event?.tag || event || {};
    let idHex = "";
    let idBytes = [];
    if (Array.isArray(tag.id)) {
      idBytes = tag.id;
      idHex = bytesToHex(tag.id);
    } else if (Array.isArray(tag.idBytes)) {
      idBytes = tag.idBytes;
      idHex = bytesToHex(tag.idBytes);
    } else if (typeof tag.id === "string") {
      idHex = tag.id.toUpperCase();
    }
    const techTypes = Array.isArray(tag.techTypes) ? tag.techTypes : [];
    return {
      eventType: event?.type || "tag",
      uid: idHex,
      uidMasked: maskUid(idHex),
      idBytes,
      techTypes,
      tagType: tag.type || null,
      maxSize: tag.maxSize ?? null,
      isWritable: tag.isWritable ?? null,
      canMakeReadOnly: tag.canMakeReadOnly ?? null,
      ndefRecords: Array.isArray(tag.ndefMessage) ? tag.ndefMessage : Array.isArray(tag.ndefRecords) ? tag.ndefRecords : [],
      details: tag.details || null,
      probes: Array.isArray(tag.probes) ? tag.probes : [],
      raw: tag
    };
  }
  function emptyResult(reason, brand = null) {
    return {
      supported: false,
      brand,
      balance: null,
      history: [],
      reason: reason || "Kartu/format tidak didukung atau data saldo/riwayat tidak dapat dibaca.",
      confidence: "none"
    };
  }
  var parsers = {
    generic() {
      return emptyResult("Format e-money tidak dikenali atau data saldo/riwayat tidak terbuka tanpa spesifikasi penerbit.");
    },
    mandiri() {
      return emptyResult("Parser Mandiri e-money belum memiliki spesifikasi penerbit resmi. Baca saldo diagnostik (jika ada) bersifat tafsiran belum terverifikasi.", "mandiri");
    },
    flazz() {
      return emptyResult("Parser BCA Flazz belum memiliki spesifikasi penerbit (AID/struktur/akses).", "flazz");
    },
    tapcash() {
      return emptyResult("Parser BNI TapCash belum memiliki spesifikasi penerbit (AID/struktur/akses).", "tapcash");
    },
    brizzi() {
      return emptyResult("Parser BRI Brizzi belum memiliki spesifikasi penerbit (AID/struktur/akses).", "brizzi");
    }
  };
  function runParser(tag, brandKey) {
    const key = brandKey && parsers[brandKey] ? brandKey : "generic";
    try {
      const result = parsers[key](tag) || emptyResult();
      result.brand = result.brand || (key !== "generic" ? key : null);
      const probes = Array.isArray(tag?.probes) ? tag.probes : [];
      for (const p of probes) {
        if (p && p.accepted && p.balanceOk && p.balanceInterpretation && typeof p.balanceInterpretation.value === "number") {
          if (result.balance == null) {
            result.balance = p.balanceInterpretation.value;
            result.balanceRawHex = p.balanceRawHex || p.balanceResponseHex || "";
            result.balanceInterpretationNote = "tafsiran, belum terverifikasi";
            result.balanceSource = p.label || "";
          }
        }
      }
      result.history = Array.isArray(result.history) ? result.history.slice(0, 10) : [];
      return result;
    } catch (e) {
      return emptyResult(`Gagal membaca kartu: ${e?.message || "error"}`, key !== "generic" ? key : null);
    }
  }
  var scanListeners = [];
  var active = false;
  function getNativeDiag() {
    try {
      return Capacitor.isNativePlatform() ? Capacitor.registerPlugin("NfcDiagnostic") : null;
    } catch {
      return null;
    }
  }
  async function isSupported() {
    if (!Capacitor.isNativePlatform()) {
      return { supported: false, status: "NO_NFC", reason: "NFC hanya tersedia di aplikasi Android dengan perangkat ber-NFC." };
    }
    const native = getNativeDiag();
    if (native && native.getStatus) {
      try {
        const st = await native.getStatus();
        const supported = Boolean(st?.supported);
        const status = st?.status || (supported ? "NFC_OK" : "NO_NFC");
        return { supported, status, reason: supported ? "" : "Perangkat tidak memiliki NFC." };
      } catch {
      }
    }
    try {
      const res = await CapacitorNfc.isSupported();
      let status = "NFC_OK";
      try {
        const st = await CapacitorNfc.getStatus();
        status = st?.status || status;
      } catch {
      }
      const supported = Boolean(res?.supported);
      return { supported, status, reason: supported ? "" : "Perangkat tidak memiliki NFC." };
    } catch (e) {
      return { supported: false, status: "NO_NFC", reason: e?.message || "NFC tidak tersedia." };
    }
  }
  function friendlyScanError(err) {
    const msg = String(err?.message || err || "").toLowerCase();
    if (msg.includes("tag was lost") || msg.includes("taglost") || msg.includes("tag lost") || msg.includes("transceive failed")) {
      return "Kartu terlepas saat dibaca (TagLost). Tempelkan kembali kartu dan tahan stabil hingga pembacaan selesai.";
    }
    if (msg.includes("timeout") || msg.includes("timed out")) {
      return "Waktu baca habis (timeout). Tempelkan kembali kartu dan coba lagi.";
    }
    if (msg.includes("cancel")) {
      return "Scan dibatalkan.";
    }
    if (msg.includes("disabled")) {
      return "NFC nonaktif. Aktifkan NFC di pengaturan perangkat, lalu tempelkan kartu kembali.";
    }
    if (msg.includes("no nfc") || msg.includes("not supported")) {
      return "Perangkat/NFC tidak tersedia. Pastikan perangkat mendukung NFC dan aktif.";
    }
    return err?.message || "Terjadi kesalahan saat membaca NFC. Coba tempelkan kartu kembali.";
  }
  async function startScan(onTag, onError, options = {}) {
    const support = await isSupported();
    if (!support.supported) throw new Error(support.reason || "NFC tidak didukung pada perangkat ini.");
    if (support.status === "NFC_DISABLED") throw new Error("NFC nonaktif. Aktifkan NFC di pengaturan perangkat.");
    await stopScan();
    active = true;
    const native = getNativeDiag();
    if (options && options.diagnostic && native && native.startDiagnosticScan) {
      try {
        const result = await native.startDiagnosticScan({
          flags: Number.isInteger(options.androidReaderModeFlags) ? options.androidReaderModeFlags : 1 | 2 | 4 | 8 | 128,
          timeoutMs: Number.isInteger(options.timeoutMs) ? options.timeoutMs : 3e4,
          probes: Array.isArray(options.probes) ? options.probes : PUBLIC_PROBES
        });
        if (!active) return;
        active = false;
        const tag = normalizeTag(result);
        onTag && onTag(tag);
        return;
      } catch (e) {
        active = false;
        const err = new Error(friendlyScanError(e));
        err.code = e?.code;
        throw err;
      }
    }
    const handler = (event) => {
      if (!active) return;
      try {
        onTag && onTag(normalizeTag(event));
      } catch (e) {
        onError && onError(new Error(friendlyScanError(e)));
      }
    };
    const listeners = [];
    for (const name of ["nfcEvent", "tagDiscovered"]) {
      try {
        listeners.push(await CapacitorNfc.addListener(name, handler));
      } catch {
      }
    }
    scanListeners = listeners.filter(Boolean);
    const scanOpts = {
      alertMessage: options.alertMessage || "Tempelkan kartu e-money ke bagian belakang ponsel.",
      invalidateAfterFirstRead: false
    };
    if (Number.isInteger(options.androidReaderModeFlags)) {
      scanOpts.androidReaderModeFlags = options.androidReaderModeFlags;
    }
    await CapacitorNfc.startScanning(scanOpts);
  }
  async function stopScan() {
    active = false;
    for (const l of scanListeners) {
      try {
        await l.remove();
      } catch {
      }
    }
    scanListeners = [];
    try {
      const native = getNativeDiag();
      if (native && native.stopDiagnosticScan) await native.stopDiagnosticScan();
    } catch {
    }
    try {
      await CapacitorNfc.stopScanning();
    } catch {
    }
  }
  async function showSettings() {
    try {
      await CapacitorNfc.showSettings();
    } catch {
    }
  }
  function val(v, na = "N/A") {
    return v === null || v === void 0 || v === "" ? na : v;
  }
  function buildDiagnosticReport(tag) {
    const t = tag || {};
    const techs = Array.isArray(t.techTypes) ? t.techTypes : [];
    const ndef = Array.isArray(t.ndefRecords) ? t.ndefRecords : [];
    const d = t.details || {};
    const uidMasked = t.uidMasked || maskUid(t.uid || "");
    const lines = [];
    lines.push("KasKu NFC - Mode Diagnostik (READ-ONLY)");
    lines.push("Waktu: " + (/* @__PURE__ */ new Date()).toISOString());
    lines.push("");
    lines.push("[Tag]");
    lines.push("Teknologi tag: " + (techs.length ? techs.join(", ") : "(tidak terdeteksi)"));
    lines.push("Tipe tag (plugin): " + val(t.tagType, "N/A"));
    lines.push("Event: " + val(t.eventType, "tag"));
    lines.push("UID (tersamar, 2 byte awal+akhir): " + uidMasked);
    lines.push("maxSize (plugin): " + (t.maxSize != null ? t.maxSize + " byte" : "N/A"));
    lines.push("isWritable: " + (t.isWritable == null ? "N/A" : String(t.isWritable)));
    lines.push("canMakeReadOnly: " + (t.canMakeReadOnly == null ? "N/A" : String(t.canMakeReadOnly)));
    lines.push("NDEF records: " + (ndef.length ? ndef.length + " record" : "0 / tidak ada"));
    lines.push("");
    lines.push("[NfcA]");
    if (d.nfcA) {
      lines.push("ATQA: " + val(d.nfcA.atqa, "N/A"));
      lines.push("SAK: " + val(d.nfcA.sak, "N/A"));
      if (d.nfcA.maxTransceiveLength != null) lines.push("Max transceive length (NfcA): " + d.nfcA.maxTransceiveLength);
      if (d.nfcA.timeout != null) lines.push("Timeout (ms): " + d.nfcA.timeout);
    } else {
      lines.push("ATQA: N/A (tidak tersedia/tidak diekspos)");
      lines.push("SAK: N/A (tidak tersedia/tidak diekspos)");
    }
    lines.push("");
    lines.push("[IsoDep]");
    if (d.isoDep) {
      lines.push("Historical bytes: " + val(d.isoDep.historicalBytes, "N/A"));
      lines.push("Hi-layer response: " + val(d.isoDep.hiLayerResponse, "N/A"));
      if (d.isoDep.maxTransceiveLength != null) lines.push("Max transceive length (IsoDep): " + d.isoDep.maxTransceiveLength);
      if (d.isoDep.isExtendedLengthApduSupported != null) lines.push("Extended length APDU: " + d.isoDep.isExtendedLengthApduSupported);
      if (d.isoDep.timeout != null) lines.push("Timeout (ms): " + d.isoDep.timeout);
    } else {
      const hasIso = techs.some((x) => /IsoDep/i.test(x));
      lines.push("Historical bytes / hi-layer response: " + (hasIso ? "N/A" : "N/A (IsoDep tidak terdeteksi)"));
      lines.push("Max transceive length: N/A");
    }
    lines.push("");
    lines.push("[MifareClassic]");
    if (d.mifareClassic) {
      lines.push("Tipe: " + val(d.mifareClassic.typeName, val(d.mifareClassic.type, "N/A")));
      lines.push("Ukuran: " + (d.mifareClassic.size != null ? d.mifareClassic.size + " byte" : "N/A"));
      lines.push("Jumlah sektor: " + val(d.mifareClassic.sectorCount, "N/A"));
      lines.push("Jumlah blok: " + val(d.mifareClassic.blockCount, "N/A"));
      lines.push("Kunci/autentikasi: tidak dicoba (read-only; tanpa kunci tebakan/brute-force).");
    } else {
      lines.push("Tipe / jumlah sektor / ukuran: N/A (tidak terdeteksi/tidak diekspos; tanpa percobaan kunci).");
    }
    lines.push("");
    lines.push("[SELECT AID - IsoDep] (read-only, sumber publik/OSS tercantum)");
    const probes = Array.isArray(t.probes) ? t.probes : [];
    if (!probes.length) {
      const hasIso = techs.some((x) => /IsoDep/i.test(x));
      if (!hasIso) {
        lines.push("Status: TIDAK DILAKUKAN (tag tidak mengekspos IsoDep).");
      } else if (!d.isoDep && !d.nfcA) {
        lines.push("Status: TIDAK DILAKUKAN (detail/probing native tidak tersedia; plugin transceive IsoDep terbatas).");
      } else {
        lines.push("Status: TIDAK DILAKUKAN (tidak ada probe yang dieksekusi).");
      }
      lines.push("AID kandidat diuji: tidak ada. SW1 SW2: - . Panjang FCI: - . AID diterima: tidak ada.");
      lines.push("Sumber AID/spesifikasi: tidak ada yang dieksekusi (tidak mengarang AID).");
    } else {
      let anyAccepted = false;
      probes.forEach((p, i) => {
        if (p.error && !p.aidHex) {
          lines.push("- " + p.error);
          return;
        }
        const sw = p.sw1sw2 || "-";
        const fciLen = p.fciLength != null ? p.fciLength : "-";
        const accepted = p.accepted ? "YA" : "TIDAK";
        if (p.accepted) anyAccepted = true;
        lines.push(i + 1 + ". " + (p.label || "Probe"));
        if (p.aidHex) lines.push("   AID (APDU): " + p.aidHex);
        lines.push("   SW1SW2: " + sw + " | Panjang respons/FCI: " + fciLen + " | Diterima: " + accepted);
        if (p.balanceOk && p.balanceRawHex) {
          lines.push("   [Baca saldo read-only]");
          lines.push("   Hasil mentah (hex): " + p.balanceRawHex);
          if (p.balanceInterpretation && p.balanceInterpretation.formatted) {
            lines.push("   Tafsiran saldo (belum terverifikasi): " + p.balanceInterpretation.formatted + " (nilai: " + p.balanceInterpretation.value + ", " + (p.balanceInterpretation.currency || "IDR") + ", encoding: " + (p.balanceInterpretation.type || "-") + ")");
          } else if (p.balanceInterpretation && p.balanceInterpretation.value != null) {
            lines.push("   Tafsiran saldo (belum terverifikasi): " + p.balanceInterpretation.value);
          } else {
            lines.push("   Tafsiran saldo (belum terverifikasi): -");
          }
        } else if (p.balanceResponseHex) {
          lines.push("   Baca saldo SW: " + (p.balanceSw1sw2 || "-") + " | Raw: " + p.balanceResponseHex);
        } else if (p.balanceError) {
          lines.push("   Baca saldo: gagal (" + p.balanceError + ")");
        }
        if (p.error) lines.push("   Catatan: " + p.error);
      });
      if (!anyAccepted) lines.push("Ringkasan: tidak ada AID yang diterima pada probe yang diuji.");
      lines.push("Sumber: Proxmark3 aidlist (BNI TapCash AID), agusibrahim/emoney_reader_demo (Mandiri e-money contoh APDU) \u2014 publik/OSS, dikutip di kode.");
    }
    lines.push("");
    lines.push("[Baca saldo (read-only)]");
    const balProbe = probes.find((p) => p && p.balanceOk && p.balanceRawHex);
    if (balProbe) {
      lines.push("Hasil mentah (hex): " + balProbe.balanceRawHex);
      if (balProbe.balanceInterpretation && balProbe.balanceInterpretation.formatted) {
        lines.push("Tafsiran saldo (belum terverifikasi): " + balProbe.balanceInterpretation.formatted + " (sumber probe: " + (balProbe.label || "-") + ")");
      } else {
        lines.push("Tafsiran saldo (belum terverifikasi): -");
      }
    } else {
      lines.push("Status: belum ada saldo terbaca terverifikasi dari probe publik. Lihat hasil SELECT AID/baca saldo di atas.");
      lines.push("Hasil mentah (hex): -");
      lines.push("Tafsiran saldo (belum terverifikasi): -");
    }
    lines.push("");
    lines.push("[Catatan]");
    lines.push("- READ-ONLY: tidak menulis ke kartu, tidak top-up, tidak mengubah saldo/data, tidak brute-force/tebak kunci.");
    lines.push("- UID lengkap/nomor kartu tidak disertakan dalam salinan ini.");
    lines.push("- Flazz/Brizzi: belum ada AID/spes baca saldo publik jelas yang dieksekusi (tidak mengarang).");
    return { text: lines.join("\n"), uidMasked };
  }
  window.KasKuNfcEmoney = {
    NFC_BRANDS,
    PUBLIC_PROBES,
    isSupported,
    startScan,
    stopScan,
    showSettings,
    parseTag: runParser,
    normalizeTag,
    maskUid,
    buildDiagnosticReport,
    friendlyScanError
  };
})();
/*! Bundled license information:

@capacitor/core/dist/index.js:
  (*! Capacitor: https://capacitorjs.com/ - MIT License *)
*/

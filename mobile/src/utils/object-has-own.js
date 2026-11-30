// Older uni-app native JavaScript engines lack this ES2022 method used by the crypto libraries.
if (typeof Object.hasOwn !== "function") {
  Object.defineProperty(Object, "hasOwn", {
    configurable: true,
    writable: true,
    value(target, property) {
      return Object.prototype.hasOwnProperty.call(target, property);
    }
  });
}

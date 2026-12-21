if ('serviceWorker' in globalThis.navigator) {
  void globalThis.navigator.serviceWorker.register('/sw.js')
}

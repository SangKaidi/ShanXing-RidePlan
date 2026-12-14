// Set up the one private top-level port before the WebView's load event.
window.ridePort = new Promise(function (resolve) {
  function receive(event) {
    if (
      event.data !== "rideplan-native" ||
      !event.ports[0] ||
      (event.source && event.source !== window)
    )
      return;
    window.removeEventListener("message", receive);
    resolve(event.ports[0]);
  }
  window.addEventListener("message", receive);
});
setTimeout(function () {
  var root = document.getElementById("root");
  if (root && root.firstElementChild && root.firstElementChild.tagName === "P")
    root.innerText =
      "启动失败。请更新 Android System WebView 或 Chrome 后重新打开山行路书。";
}, 20000);

// Small floating copies of Save and Next while the full buttons are still below the screen.
// They press the real buttons, so saving, loading and analytics work exactly the same.
(function () {
  var box = document.querySelector(".result-actions, .album-actions")
  if (!box || !("ResizeObserver" in window)) return
  var save = box.querySelector("#save-button, .page-save")
  var next = box.querySelector("#explore-again-button, .page-next")
  if (!save || !next) return

  var bar = document.createElement("div")
  bar.className = "float-actions"
  bar.setAttribute("aria-hidden", "true") // screen readers and keyboards use the real buttons

  function copyOf(source, name) {
    var btn = document.createElement("button")
    btn.type = "button"
    btn.tabIndex = -1
    var sync = function () {
      // Short label on album pages, so the bar stays clear of the player's Play button
      btn.textContent = source.textContent.replace("Next random album", "Next")
      btn.className = name + (source.classList.contains("saved") ? " saved" : "")
      btn.disabled = !!source.disabled
    }
    btn.addEventListener("click", function () { source.click() })
    new MutationObserver(sync).observe(source, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class", "disabled"] })
    sync()
    bar.appendChild(btn)
  }
  copyOf(save, "float-save")
  copyOf(next, "float-next")
  document.body.appendChild(bar)

  // Comes in a second after the album screen opens, so the album is seen first.
  // Gone once more than half of a full button (about 50px high) is in view.
  var DELAY = 1000
  var ready = false
  var timer = null
  var update = function () {
    var r = box.getBoundingClientRect()
    var open = r.height > 0 // height 0: another screen is showing
    if (!open) {
      clearTimeout(timer)
      timer = null
      ready = false
    } else if (!ready && !timer) {
      timer = setTimeout(function () { timer = null; ready = true; update() }, DELAY)
    }
    bar.classList.toggle("is-visible", open && ready && r.top > window.innerHeight - 30)
  }
  window.addEventListener("scroll", update, { passive: true })
  window.addEventListener("resize", update)
  new ResizeObserver(update).observe(box) // also fires when the album screen opens or closes
  new ResizeObserver(update).observe(document.body) // content above can push the buttons up or down
  update()
})()

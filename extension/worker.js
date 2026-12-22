chrome.action.onClicked.addListener((tab) => {
  chrome.windows.create({
    url: chrome.runtime.getURL('panel.html#' + tab.id),
    type: 'popup',
    width: 435,
    height: 590,
  })
})

// Android asks for the action label when opening its selection toolbar and
// calls again on tap. Never pass selected post text through the native bridge.
export function postSelectionAction(apply: boolean, label: string): string | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null

  // The start of a Range stays the same even when the handles are reversed.
  const range = selection.getRangeAt(0)
  const node = range.startContainer
  const start = node instanceof Element ? node : node.parentElement
  if (!start || start.closest('input, textarea, [contenteditable]')) return null
  const body = start.closest('[data-post-selection]')
  if (!body || !body.contains(range.endContainer)) return null

  if (apply) {
    // Extend the real system selection. Do not include controls or the next post.
    selection.setBaseAndExtent(node, range.startOffset, body, body.childNodes.length)
  }
  return label
}

// Only Bastyon uses this PostCSS plugin. SFC styles already have Vue scope ids.
export const barteronCss = {
  postcssPlugin: 'barteron-scope',
  Once(root) {
    root.walkRules((rule) => {
      const file = rule.source?.input.file?.replaceAll('\\', '/') || ''
      if (
        !/\/(packages\/barteron\/src\/styles\/(base|tokens)|leaflet\/dist\/leaflet)\.css$/.test(
          file
        )
      )
        return
      if (rule.parent.type === 'atrule' && rule.parent.name.endsWith('keyframes')) return
      rule.selectors = rule.selectors.map((selector) => {
        const scope = '[data-barteron]'
        if (/^(:root|html|body)\b/.test(selector)) {
          if (selector === 'body') rule.walkDecls('min-height', (decl) => decl.remove())
          return selector.replace(/^(:root|html|body)\b/, scope)
        }
        if (selector.startsWith('[data-theme=')) return scope + selector
        return ':where(' + scope + ') ' + selector
      })
    })
  },
}

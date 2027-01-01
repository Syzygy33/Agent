/* Shows full-colour vendor mark layers in the Claude-style model picker on
 * both themes. The skin's stock stylesheet hides a separate colour layer on
 * dark canvases and shows the mono layer instead; these overrides restore the
 * colour layer and hide the separate mono layer. Marks drawn as one combined
 * layer keep their own artwork. The `!important` declarations outrank the
 * skin rules regardless of stylesheet order or later skin reloads. */
window.__ModuleLoader__.load({
  id: 'dsh-model-color-icons',
  factory() {
    const STYLE_ID = 'dsh-model-color-icons-style'
    const CSS = [
      'body[data-dsh-claude-style] .dsh-claude-model-combine .dsh-combine-mark-color:not(.dsh-combine-mark-mono){display:block!important}',
      'body[data-dsh-claude-style] .dsh-claude-model-combine .dsh-combine-mark-mono:not(.dsh-combine-mark-color){display:none!important}',
    ].join('\n')

    return {
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style')
          style.id = STYLE_ID
          style.dataset.plugin = 'dsh-model-color-icons'
          style.dataset.pluginCss = 'dsh-model-color-icons/style.css'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'dsh-model-color-icons: colour mark stylesheet')
      },
    }
  },
})

window.__ModuleLoader__.load({
  id: '@local/firefox-bidi-ui',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Copy namespace registered with the Client locale service. */
    const NS = 'firefoxBidiUi'
    /** Browser-relative routes served by this bundle's Host half. */
    const STATUS_ROUTE = 'plugin/firefox-bidi/status'
    const DISCONNECT_ROUTE = 'plugin/firefox-bidi/disconnect'
    /** Poll interval while the page is visible. */
    const POLL_MS = 5000

    const css = `
.dfbx-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dfbx-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dfbx-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dfbx-btn[data-busy='true'] { opacity: 0.6; cursor: progress; }
.dfbx-ring {
  fill: none;
  stroke: currentColor;
  stroke-width: 1;
  stroke-opacity: 0.5;
  /* Dashed ring = no session; the solid ring marks a live one. */
  stroke-dasharray: 2 2;
}
.dfbx-btn[data-state='connected'] .dfbx-ring {
  stroke: var(--dsw-alias-state-success-primary);
  stroke-opacity: 0.9;
  stroke-dasharray: none;
}
.dfbx-dot { fill: var(--dsw-alias-state-idle-primary); }
.dfbx-btn[data-state='connected'] .dfbx-dot { fill: var(--dsw-alias-state-success-primary); }
.dfbx-btn[data-state='occupied'] .dfbx-dot { fill: var(--dsw-alias-state-warn-primary); }
.dfbx-btn[data-state='down'] .dfbx-dot { fill: var(--dsw-alias-state-error-primary); }
`

    /**
     * Derive the button's visual state from one status answer.
     * @param {{ phase: string, status: object|null }} snapshot - latest read.
     * @returns {'connected'|'free'|'occupied'|'down'|'unknown'} display state.
     */
    function stateOf(snapshot) {
      const status = snapshot.status
      if (status === null || status === undefined) return 'unknown'
      if (status.connected) return 'connected'
      const firefox = status.firefox ?? {}
      if (firefox.reachable !== true) return 'down'
      return firefox.ready === false ? 'occupied' : 'free'
    }

    /**
     * Poll the Host status route while the page is visible.
     * @returns {{ snapshot: object, refresh: () => Promise<void> }} latest read plus a manual refresh.
     */
    function useBidiStatus() {
      const [snapshot, setSnapshot] = React.useState({ phase: 'loading', status: null, error: null })
      const alive = React.useRef(true)

      const read = React.useCallback(async () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        try {
          const response = await fetch(STATUS_ROUTE, { headers: { accept: 'application/json' } })
          const payload = await response.json()
          if (!alive.current) return
          if (payload !== null && typeof payload === 'object' && payload.ok === true) {
            setSnapshot({ phase: 'ready', status: payload.status ?? null, error: null })
          } else {
            const detail = payload !== null && typeof payload === 'object' ? payload.error : undefined
            setSnapshot({ phase: 'ready', status: null, error: typeof detail === 'string' ? detail : 'status request failed' })
          }
        } catch (error) {
          if (alive.current) setSnapshot({ phase: 'error', status: null, error: String(error) })
        }
      }, [])

      React.useEffect(() => {
        alive.current = true
        void read()
        const timer = setInterval(() => { void read() }, POLL_MS)
        const onVisibility = () => {
          if (document.visibilityState === 'visible') void read()
        }
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          alive.current = false
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [read])

      return { snapshot, refresh: read }
    }

    /**
     * Header entry: one dot for the live BiDi session, click to disconnect.
     * @param {{ t: (key: string) => string }} props - locale seat.
     * @returns {import('react').ReactElement} the button.
     */
    function BidiButton({ t }) {
      const { snapshot, refresh } = useBidiStatus()
      const [busy, setBusy] = React.useState(false)
      const state = stateOf(snapshot)
      const label = t(`title.${state}`)

      const onClick = async () => {
        if (busy) return
        setBusy(true)
        try {
          // Disconnecting leaves Firefox free; any other state only re-reads.
          if (state === 'connected') {
            await fetch(DISCONNECT_ROUTE, { method: 'POST', headers: { accept: 'application/json' } })
          }
          await refresh()
        } catch (_error) {
          // The next poll publishes the reachable state; a failed click must
          // not remove the button.
        } finally {
          setBusy(false)
        }
      }

      return h(
        React.Fragment,
        null,
        h('style', null, css),
        h(
          'button',
          {
            type: 'button',
            className: 'dfbx-btn',
            'data-state': state,
            'data-busy': String(busy),
            'aria-label': label,
            title: label,
            onClick,
          },
          h(
            'svg',
            { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
            h('circle', { className: 'dfbx-dot', cx: 8, cy: 8, r: 4 }),
            h('circle', {
              className: 'dfbx-ring', cx: 8, cy: 8, r: 6.5,
            }),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, {
          en: {
            'title.connected': 'Firefox BiDi: connected — click to disconnect',
            'title.free': 'Firefox BiDi: not connected — click to refresh',
            'title.occupied': 'Firefox BiDi: Firefox holds an active session — restart Firefox to free it',
            'title.down': 'Firefox BiDi: Firefox is not reachable on the remote-debugging port',
            'title.unknown': 'Firefox BiDi: status unavailable',
          },
          zh: {
            'title.connected': 'Firefox BiDi：已连接，点击断开',
            'title.free': 'Firefox BiDi：未连接，点击刷新',
            'title.occupied': 'Firefox BiDi：Firefox 上有一个活跃会话占用，需重启 Firefox 才能释放',
            'title.down': 'Firefox BiDi：远端调试端口连不上 Firefox',
            'title.unknown': 'Firefox BiDi：状态不可用',
          },
        }), 'firefox-bidi-ui: dictionaries')

        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'firefox-bidi-ui',
          order: 30,
          locale: NS,
        }, BidiButton))
      },
    }
  },
})

# dsh-firefox-bidi-ui

DeepSeek Harness 的 Firefox BiDi 会话状态按钮：在会话窗口顶部显示一个圆点，随时看 Firefox 的 BiDi 会话是否被占用，点一下即可断开。

- **已连接**：实心绿环，点击主动断开
- **空闲**：虚线圈，点击刷新状态
- **被占用**：橙色点，说明 Firefox 上还有活跃会话（只能重启 Firefox 释放）
- **连不上**：红色点，远端调试端口没通

## 组成

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 半。注册 `GET /plugin/firefox-bidi/status` 与 `POST /plugin/firefox-bidi/disconnect`，转调 MCP 工具 `mcp__firefox-bidi__firefox_bidi_status` / `mcp__firefox-bidi__firefox_bidi_close_session`；两个路由都先过 `ctx.connection.requestRejection` 的 Host/Origin 校验。 |
| `client.js` | Client 半。往 `conversation.session.header.utilities` 这个 seat 注册按钮，页面可见时每 5 秒轮询一次状态。 |
| `locale/en.json`、`locale/zh.json` | 插件元信息（标题与描述）。按钮自身的文案在 `client.js` 内注册。 |
| `cordis.patch.yml` | 以 `insert` 方式把 `@local/firefox-bidi-ui` 装进组合。 |
| `icon.svg` | 插件图标。 |

## 依赖

需要先装并启用 [firefox-bidi-mcp](https://github.com/Lyoko-Jeremie/firefox-bidi-mcp)，本插件只是它的 UI 壳，工具由它注册。

Firefox 需带远端调试端口启动：

```
firefox --remote-debugging-port=9222
```

## 安装

把整个目录放进 DSH profile 的插件位置，并让 `cordis.patch.yml` 生效（本包的 `package.json` 已在 `dsh.bundle.patch` 里声明了入口）：

```yaml
- insert:
    - id: firefox-bidi-ui
      name: '@local/firefox-bidi-ui'
```

改了 Host 半（`index.js`）需重载插件或重启 DSH 才会刷新路由；只改 `client.js` 时，在 `pnpm run dev:web` 运行的情况下刷新页面即可。

## 说明

- 状态轮询只在 `document.visibilityState === 'visible'` 时发请求，隐藏的标签页不打扰 Firefox。
- 断开操作的 UI 反馈依赖下一次轮询结果：点击后立即刷新一次，失败也不会移除按钮。
- Firefox 断开 WebSocket 不会自行结束 BiDi session，残留会话由 firefox-bidi-mcp 侧的空闲回收机制处理（默认空闲 30 秒发 `session.end`）。

## License

MIT

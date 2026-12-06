# liuyi0905.github.io

这个仓库由 GitHub Pages 从 `main` 分支根目录发布，包含两个独立的静态页面。

| 地址 | 仓库位置 | 内容 |
| --- | --- | --- |
| [主站 `/`](https://liuyi0905.github.io/) | `index.html`、[`calendar/`](./calendar/) | 今日历，按设备时区显示日期，可切换月份 |
| [墨页 `/moye/`](https://liuyi0905.github.io/moye/) | [`moye/`](./moye/) | Markdown 笔记工具，开发与使用说明见 [墨页 README](./moye/README.md) |

## 本地预览

在仓库根目录启动静态服务器。

```bash
python3 -m http.server 3000 --bind 127.0.0.1
```

可打开 [今日历](http://127.0.0.1:3000/) 或 [墨页](http://127.0.0.1:3000/moye/)。

## 发布

推送到 `main` 后，GitHub Pages 会更新网站。发布状态可在仓库的 [Actions 页面](https://github.com/liuyi0905/liuyi0905.github.io/actions)查看。

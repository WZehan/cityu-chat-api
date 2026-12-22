# CityU Chat API

通过本机 API Key 把问题送到自己 Chrome 里的 CityUHK Chatbot。扩展将问题填入草稿，**每条消息都要由你核对后点击学校网页的 Send**。学校返回回复并更新额度后，调用方会收到 OpenAI Chat Completions 格式的结果。

非校方项目。使用前请确认学校条款允许你的用途。使用自己的账号和额度，模型需要联网。v0.2.0 已在 Apple 芯片 Mac 上完成一次真实账号往返测试。其他平台的启动包未做实机验证。

## 下载

安装 Google Chrome，完整解压 [最新发行版](https://github.com/WZehan/cityu-chat-api/releases/latest) 中与你电脑匹配的 ZIP 到固定目录。启动包包含 Node.js 和 extension 文件夹。无需 Codex、MCP、远程调试或额外的浏览器实例。

| 系统 | 下载 | 启动 |
| --- | --- | --- |
| Mac M 系列 | [darwin-arm64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-darwin-arm64.zip) | 双击 Start.command |
| Mac Intel | [darwin-x64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-darwin-x64.zip) | 双击 Start.command |
| Windows x64 | [win-x64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-win-x64.zip) | 双击 Start.cmd |
| Linux x64 桌面 | [linux-x64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-linux-x64.zip) | 解压后执行 `bash Start.command` |

启动包未做应用签名或公证。可对照同一发行版的 SHA256SUMS 校验。若系统阻止运行，请使用下方源码方式，无需关闭系统保护。

## 首次使用

1. 在日常 Chrome 打开 `chrome://extensions`，开启开发者模式，点击「加载未打包的扩展程序」，选择解压目录下的 **extension** 文件夹。保留这个文件夹。更新版本时换用新版目录并重新加载扩展。
2. 启动上表对应的文件，保留终端和自动打开的配对控制台。点「复制一次性配对码」。
3. 自行登录 [学校 Portal](https://www.cityu.edu.hk/portal/category/5)，进入 Chat Now，阅读学校提示。使用英文页面，选好模型和思考模式，点击 New conversation 新建空白对话。
4. 在这个 Chatbot 标签页点击 Chrome 扩展菜单中的 **CityU Chat API · 手动确认**。把配对码粘贴到扩展窗口，点「连接当前 Chatbot」。保持该窗口和 Chatbot 页面打开。
5. 回到本地控制台复制 **API Key**，交给自己信任的本地程序。下方示例会提交一条请求。草稿出现后，检查完整问题和当前模型，亲自点击学校网页的 **Send**。如果不想发送，请在扩展窗口点「拒绝并撤回草稿」。
6. 下一次调用前请在网页新建空白对话。结束使用时在控制台点「停止本地服务」或在终端按 Ctrl+C，再关掉扩展窗口。单独关闭控制台不会停止服务。

每次重启都要重新配对并复制新 API Key。配对码只供扩展使用，首次配对成功后失效。密钥、配对码及控制台启动链接都应保密。配对窗口关闭后若有残留草稿，请自行清空。控制台的「断开并重新配对」可取消等待并签发新配对码。

## Python 示例

安装 `pip install openai`。运行后粘贴本地 API Key，脚本会读取当前模型、打印额度并等待你在网页确认。发送会消耗学校额度并可能留在学校历史中。

```python
import json
from getpass import getpass
from urllib.request import Request, urlopen
from openai import OpenAI

base = "http://127.0.0.1:8787/v1"
key = getpass("Local API key: ")
client = OpenAI(base_url=base, api_key=key, max_retries=0, timeout=270)
print([m.id for m in client.models.list().data])
req = Request(base + "/quota", headers={"Authorization": "Bearer " + key})
with urlopen(req, timeout=10) as response:
    quota = json.load(response)
print(quota)
print("请在学校 Chatbot 核对草稿并点击 Send")
reply = client.chat.completions.create(
    model=quota["model"],
    messages=[{"role": "user", "content": "请用一句话解释递归。"}],
)
print(reply.choices[0].message.content)
```

## API 与限制

仅监听 127.0.0.1。所有 /v1 接口用 `Authorization: Bearer <本地密钥>`，请从本机后端调用。请勿共享密钥、开放公网或把密钥写入前端。

| 方法和路径 | 说明 |
| --- | --- |
| GET /v1/models | 当前页面提供的模型，使用 id 调用，name 是显示名 |
| GET /v1/quota | 当前所选模型的 model、remaining、last_cost 及 unit。学校字数不能直接换算为 token |
| POST /v1/chat/completions | 只接受当前模型和一条纯文本 user 消息。最多 8000 字符，请求上限 64 KiB。学校页面可能另有长度限制 |

- 同时只处理一个请求。确认和等待回复共限 240 秒。关闭调用方的自动重试。stream=true 在取得完整回复后以 SSE 格式一次返回内容。
- 本版本只支持单轮新对话。模型和思考模式在网页选择。没有工具调用、图片、多条历史、自动切换模型或后台发送。与 v0.1.0 的续聊和全模型额度查询不兼容。
- 不要按回车、修改草稿、刷新页面或同时发送其他消息。扩展只接受网页 Send 的本人点击事件，核对新增消息顺序、问题内容、模型、回复稳定性和额度变化。未匹配就不交付结果。
- 401 请重新复制密钥。409 请检查是否已拒绝、模型不匹配、存在草稿或需要新建空白对话。503 请检查登录、配对和窗口。504 表示超时。若发送后断线或额度未及时更新，学校可能已扣费，请先核对网页再决定是否重试。撤回草稿或取消本地请求无法撤销已发送的内容。
- 如果学校显示 Access denied 或 Error 15，请停止尝试并联系学校 IT。网页布局和额度更新方式变化可能影响适配。

## 权限与开发

扩展使用 activeTab 和 scripting 操作你主动选择的 Chatbot 页，使用 127.0.0.1 的主机权限连接本地服务。扩展窗口打开并配对后定期检查本地请求和页面状态。代理不导出学校 Cookie，不接收学校密码，不建立聊天数据库。浏览器、剪贴板和调用方可能保留内容。

源码启动需要 Node.js 22.14+。在源码根目录执行 `npm start`，默认端口 8787，可设置环境变量 CITYU_PORT（1024–65535）。运行 `npm test` 检查接口、配对和取消流程。在 macOS 或 Linux 上运行 `npm run bundle` 制作启动包，需 bash、curl、tar、unzip、zip、perl 和 shasum。脚本校验 Node.js 后打包。开发目录保留上一版独立浏览器代码供兼容性参考，手动确认启动包仅含新模式。

[MIT](LICENSE) 适用于项目代码。启动包内 Node.js 沿用其自带许可证。项目许可证不授予学校服务访问权。

# CityU Chat API

在自己的电脑上，把已登录的 CityUHK Chatbot 网页接到本地项目。附中文控制台、模型和额度查询，以及 OpenAI Chat Completions 的文本调用子集。非校方项目，使用前请确认学校条款允许你的用途。

**代理在本机运行，聊天需要联网。** 使用自己的学校账号和额度。无需云端部署、MCP 或打开日常 Chrome 的远程调试。请保留启动器打开的独立 Chrome 窗口，登录过期时在学校网页重新登录。

## 下载与启动

先安装 Google Chrome。到 [Releases](https://github.com/WZehan/cityu-chat-api/releases/latest) 下载对应启动包，完整解压。启动包已含 Node.js 和 Playwright Core。

| 系统 | 下载 | 启动 |
| --- | --- | --- |
| Mac M 系列 | [darwin-arm64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-darwin-arm64.zip) | 双击 Start.command |
| Mac Intel | [darwin-x64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-darwin-x64.zip) | 双击 Start.command |
| Windows x64 | [win-x64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-win-x64.zip) | 双击 Start.cmd |
| Linux x64 桌面 | [linux-x64](https://github.com/WZehan/cityu-chat-api/releases/latest/download/cityu-chat-api-linux-x64.zip) | 解压后执行 `bash Start.command` |

启动包未做应用签名或公证。可对照同一发行版的 SHA256SUMS 校验。若系统阻止运行，请使用下方源码方式，无需关闭系统保护。

1. 在自动打开的控制台点「打开学校 Portal」，仅在学校官方登录流程中输入账号、密码和 MFA。进入 Chat Now，自行阅读页面提示并决定是否接受。
2. 等控制台显示已连接，复制 Base URL 和 API Key。默认地址为 `http://127.0.0.1:8787/v1`。可试发一条消息，会消耗学校额度。
3. 用完关闭控制台标签页或按 Ctrl+C。每次启动都生成新密钥。更换密钥会让旧密钥和续聊 ID 失效。

## Python 示例

安装 `pip install openai`，在终端运行以下脚本。密钥在本次运行时输入。使用前先在网页选择有剩余额度的模型。

```python
from getpass import getpass
from openai import OpenAI
from urllib.request import Request, urlopen
import json

base = "http://127.0.0.1:8787/v1"
key = getpass("Local API key: ")
client = OpenAI(base_url=base, api_key=key, max_retries=0, timeout=120)
req = Request(base + "/quota", headers={"Authorization": "Bearer " + key})
with urlopen(req) as response:
    quota = json.load(response)
print(quota)
answer = client.chat.completions.create(
    model=quota["model"],
    messages=[{"role": "user", "content": "请用一句话解释什么是递归。"}],
)
print(answer.choices[0].message.content)
```

## 接口约定

所有 /v1 请求都需 `Authorization: Bearer <本地密钥>`。请从自己的后端或命令行调用。只监听 127.0.0.1，拒绝跨域网页调用。不要共享密钥、开放公网或把它写进前端和仓库。

| 方法与路径 | 行为 |
| --- | --- |
| GET /v1/models | 读取当前网页的模型 ID 和名称 |
| GET /v1/quota | 当前模型的剩余字数 remaining、下次更新 renew、上次消耗 last_cost 和网页显示的历史计数 history。总额无法推算时 total 为 null |
| GET /v1/quota?all=true | 逐个切换模型并尝试恢复原选择。续聊期间禁用 |
| POST /v1/chat/completions | JSON 传 model 和 messages。每次只支持一条 user 纯文本，最多 8000 字符，整个请求不超过 64 KiB，网页可能有更低限制 |
| DELETE /v1/conversation | 释放本地续聊 ID，学校历史仍保留 |

- 默认尝试新建对话。要续聊，首次传 `"conversation_id":"new"`，后续传响应的 conversation_id 并使用同一模型。Python SDK 用 `extra_body={"conversation_id":"new"}`。只保留一条活动对话，另发新问题、刷新页面或手动操作可能中断续聊。实际记忆范围由学校决定。
- 可选 reasoning_effort 为 low / medium / high，分别对应 Quick Reply / Balanced Thinking / Deep Thinking。需要网页支持，省略沿用网页设置。
- stream=true 在拿到完整回复后按 SSE 格式返回，不逐字生成。不支持工具调用、图片、system、多条历史或其他额外参数。额度单位按学校页面显示，不能直接换算成模型 token。
- 401 请重新复制密钥，409 请检查并发或续聊 ID，503 请检查登录与页面状态。502 或超时可能已经扣费，先核对网页再决定是否重试。请关闭客户端自动重试，一次只发一个请求。
- 适配英文 Portal 页面。运行期间不要同时操作聊天框。网页结构或按钮名称变化可能导致功能失效。控制台展示最近读取的各模型额度，切换账号前请重启。

## 源码运行

安装 Node.js 24 和 Google Chrome，在源码目录执行以下命令。端口冲突时可设置环境变量 CITYU_PORT（1024 至 65535）。

```sh
npm ci --ignore-scripts
npm test
npm start
```

在 macOS 或 Linux 上运行 `npm run bundle` 制作启动包，需要 bash、curl、tar、unzip、zip、perl 和 shasum。脚本下载并校验 Node.js 运行时。运行时包仅供启动，开发和测试请下载源码。

## 数据与许可

Playwright 在临时浏览器环境中操作可见聊天界面，观察页面资源完成状态。项目不导出登录 Cookie，不提供后台续期，不在代理端建立聊天数据库。聊天内容会发送到学校服务并可能保存在学校历史中。浏览器、剪贴板和调用方也可能保留数据。只在可信的个人电脑上运行。

[MIT](LICENSE) 适用于本项目代码。发行包内 Node.js 和 Playwright Core 分别保留各自许可证与声明。许可证不授予学校服务访问权。

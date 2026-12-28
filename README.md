# BuildingScore · 建筑即乐谱

在一张建筑照片里，哪一片屋面在吹笛子？哪一根柱子接过了旋律？

BuildingScore 把可见的建筑构件编成一首约 58 秒的合奏。乐器起音时，白色线条沿照片中的构件展开。点开分谱，可以找到每个声音的位置、音区和音乐职能。

**[下载 Windows 和 Mac 一键启动包](https://github.com/furong1229/BuildingScore/releases/tag/v0.9.17)**　·　[在线体验](https://buildingscore-performance.zihao2219218631.chatgpt.site/)　·　[下载有声演奏](https://github.com/furong1229/BuildingScore/releases/download/v0.9.12/temple.mp4)

> 在本机上传并识别建筑照片，建议配备 **16 GB 内存**，预留 **10 GB 磁盘空间**，无需独立显卡。首次安装需联网下载约 3.4 GB 的 SAM 3 模型及其他依赖。只想试听曲库时，可以跳过模型安装。[查看安装说明](docs/setup.md)

![天坛祈年殿正在演奏。左侧照片中的构件标注对应右侧播放器的当前声部。](docs/player.png)

*图为原型实录。祈年殿摄影来自 [Fong Chen](https://commons.wikimedia.org/wiki/File:Hall_of_Prayer_for_Good_Harvest.JPG)，公有领域。*

## 从祈年殿开始

1. **听一次交接**　点播放，定位到 22 秒。留意屋面的竹笛、琵琶和更高音区的竹笛如何接续，约 26 秒时宝顶以编钟应答。
2. **找出声音的来源**　展开「播放位置」，查看构件分谱。切到专业版，可以修改构件轮廓、音区和音乐职能。
3. **用同一乐句对比**　在「对比试听」中切换中国传统与西方古典。若只想比较音色，可以在专业版勾选「固定音阶与节奏」。

| 体验方式 | 可用内容 | 运行条件 |
| --- | --- | --- |
| [单文件演示](docs/BuildingScore.html) | 6 首作品、12 种配器选项、分谱、专业版手动编辑 | 下载后用桌面 Chrome 打开，无需安装模型 |
| [演奏录像](docs/temple.mp4) | 祈年殿完整有声演奏 | 任意支持 MP4 的播放器 |
| 本地网页版 | 71 首作品、配器试听、构件编辑、分享模板 | Python 3 即可启动曲库 |
| 一键启动包 | 71 首曲库、上传照片、识别构件、生成演奏 | Apple 芯片 Mac 或 Windows x64，按照首次启动提示安装 |

在线站点的新照片分析依赖项目主机在线。主机离线时可继续播放预存曲库。离线演示不会上传照片或发布作品。本地完整版点击「录制并发布」会将完整演奏视频发送到 BuildingScore 在线站点，试用曲库无需执行该操作。

## 本地运行

从版本页下载对应的 ZIP，完整解压后双击启动文件。首次运行保持联网，按回车安装 Python、识别依赖和模型。浏览器打开后，点击「上传建筑照片」，识别完成后点击播放。之后在这台电脑上双击同一文件即可使用。

| 下载 | 解压后双击 | 照片识别 |
| --- | --- | --- |
| [Apple 芯片 Mac](https://github.com/furong1229/BuildingScore/releases/download/v0.9.17/BuildingScore-v0.9.17-macOS-AppleSilicon.zip) | `Start-BuildingScore.command` | SAM 3，权重约 3.4 GB |
| [Windows x64](https://github.com/furong1229/BuildingScore/releases/download/v0.9.17/BuildingScore-v0.9.17-Windows-x64.zip) | `Start-BuildingScore.cmd` | SAM 3，权重约 3.4 GB |

每个系统只有一个启动入口。两端都直接运行原试用版的 SAM 3 图像权重，使用同一套 PyTorch 全精度计算、构件筛选、配器、排谱和动画逻辑。普通 Windows x64 电脑可使用 CPU。首次安装需要下载约 3.4 GB 权重，已安装同一份权重的电脑可直接复用。此前只有 0.85 GB 模型的用户需要重新安装识别环境。

上传照片会在本机重新识别。曲库作品保存了创作时的构件谱，部分作品经过人工校订。若要比较两台电脑，请在两边上传同一份原始文件，并保留相同的配器和演奏设置。[查看实测与限制](docs/experiments.md)

也可以从源码启动曲库。在仓库根目录运行以下命令。

```sh
python3 BuildingScore_v03/server.py --port 8765
```

打开 [普通版 · 祈年殿](http://127.0.0.1:8765/?mode=listen&sample=temple) 或 [专业版 · 清华二校门](http://127.0.0.1:8765/?mode=studio&sample=tsinghua)。Windows 可将 `python3` 改为 `py -3`。服务仅监听本机，按 Ctrl+C 退出。

系统要求与常见问题见 [本地安装说明](docs/setup.md)。

## 一张照片如何变成一份乐谱

- [分割与复核](BuildingScore_v03/building_analysis.py)　从照片中寻找主体、屋面、窗、柱和台阶，再根据屋面与立面的线索补查石栏杆、檐口、玻璃幕墙等。候选可逐一校正。
- [结构与编曲](BuildingScore_v03/engine.mjs)　以可见位置、轮廓、重复和对称关系组织入场。低音和持续和声贯穿前景乐句，尾声回到主音。
- [配器建议](BuildingScore_v03/style-match.mjs)　可信的相似建筑或可见构件组合引导系统推荐一套创作配器。用户可随时改选。中性对照只供主动比较。
- [同步绘制](BuildingScore_v03/visual.mjs)　声音与画面共享时间轴和构件标识。每个构件拥有独立的运动路径，镜头在收尾时返回全景。

## 课程实验

本仓库是《媒体计算与艺术表现》课程项目的公开版本，保留 71 份有明确照片来源的构件谱。课程评阅版另含清华学堂，并使用另一张二校门照片，因此两版的部分统计量不同。

在公开版的 2,767 个构件上，固定音阶与节奏后，改变配器保留了全部 24,273 个事件的音高。移除两条持续支撑后，多构件并奏时间占比的中位数从 99.48% 降至 84.38%。这些指标描述乐谱结构，听众对空间差异的感知仍需独立验证。

[实验方法与复现](docs/experiments.md)　·　[逐作品数据](evidence/course-v0912.json)　·　[素材来源与许可](LICENSES.md)

仓库不含个人提交材料、私有照片、模型权重或访问凭据。项目未为全部代码统一授予开放许可，第三方素材以各自的授权条款为准。

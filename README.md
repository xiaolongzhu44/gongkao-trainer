# 公考基本功刷题助手（GongKao Master）

一款面向公务员考试（国考 / 省考）的 **行测与申论基本功及方法论离线桌面刷题工具**。开箱即用，无需联网，专注于夯实行测底层基本功、建立模块化解题方法论、闭环复盘错题以及申论规范表达积累。

## 核心功能

### 1. 五大基本功训练营
针对行测最拉分、最需要肌肉记忆的底层能力，提供计时化高频特训：
- **百化分速记**（常见分数与百分数秒级互转）
- **截位直除**（资料分析多位数速算与有效数字保留）
- **增长量 / 基期速算**（高频公式与特征分数秒杀）
- **高频成语辨析**（易混近义成语语境与感情色彩对照）
- **逻辑翻译规则**（充分 / 必要条件、德摩根律、逆否等价速判）

### 2. 行测 6 大模块 76 道精选真题与仿真题
覆盖国省考核心题型，按专项模块组卷练习，支持倒计时、答题卡跳转、收藏标记与错题重刷：
- **资料分析**（分屏模式：左侧固定统计材料与表格，右侧专注作答）
- **判断推理 · 图形推理**（内置矢量 SVG 图形渲染，清晰不失真）
- **判断推理 · 逻辑 / 定义 / 类比**
- **言语理解与表达**
- **数量关系**
- **常识判断**

### 3. 交卷错题诊断与四段式方法论教学
交卷后自动按模块与题型统计正确率、用时与薄弱点，每道题配套完整 **四段式方法论解析** 并内建系统化方法论手册：
1. **题型识别**：快速抓取题干特征词与考点定位
2. **核心技巧 / 公式**：提炼可复用的秒杀思路与解题步骤
3. **易错陷阱**：拆解命题人常见干扰项与审题坑点
4. **同类举一反三**：串联相关母题与方法论条目，形成知识闭环

### 4. 申论高分范文精读与规范词背诵
- 收录 **10 篇高分申论范文**（涵盖基层治理、乡村振兴、新质生产力、数字政府、生态文明、文化传承等高频主题）
- 支持段落结构拆解、分论点批注、规范词高亮与背诵默写卡片

---

## 快速使用（推荐）

无需安装 Python 环境，直接下载独立 Windows 桌面程序即可使用：

1. 前往本仓库的 **[GitHub Releases](https://github.com/xiaolongzhu44/gongkao-trainer/releases)** 页面，下载最新版本（如 `v1.0.0` 的 `GongKaoMaster-v1.0.0-win64.exe`）。
2. 双击运行即可打开原生桌面窗口（内置 `pywebview` 桌面容器，若系统缺少 WebView2 会自动回退至 Edge / Chrome 独立应用窗口模式）。
3. **100% 离线运行**：题库、范文与方法论均已内置打包，断网可用。
4. **数据本地持久化**：刷题进度、错题本、收藏夹、基本功训练记录均自动保存在本地 SQLite 数据库中：
   ```text
   %APPDATA%\GongKaoMaster\study.db
   ```

> 仓库主页：[https://github.com/xiaolongzhu44/gongkao-trainer](https://github.com/xiaolongzhu44/gongkao-trainer)（已配置 GitHub Actions 自动构建、全量测试与 Windows `.exe` Release 发布流程）。

---

## 项目结构

```text
gongkao-trainer/
├── app.py                 # 桌面启动器（内嵌 Flask 服务 + pywebview / Chromium --app 窗口）
├── build_exe.py           # PyInstaller 单文件 .exe 打包脚本（含自动生成应用图标）
├── requirements.txt       # Python 依赖清单
├── backend/               # 后端服务、SQLite 持久化与组卷/评分引擎
│   ├── __init__.py
│   ├── db.py
│   ├── question_engine.py
│   └── server.py
├── data/                  # 内置离线题库、方法论与申论范文 JSON 数据
│   ├── core_xingce.json
│   ├── data_analysis.json
│   ├── graphic_reasoning.json
│   ├── methodology.json
│   └── shenlun_essays.json
├── frontend/              # 前端单页应用（原生 HTML/CSS/JS + SVG 图形渲染）
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── drills.js
│   ├── quiz.js
│   ├── shenlun.js
│   └── svg_graphics.js
└── tests/                 # 自动化单元测试与接口测试
    └── test_app.py
```

---

## 本地开发与源码打包

### 环境要求
- Windows 10 / 11（64 位）
- Python 3.10+

### 1. 安装依赖
```bash
pip install -r requirements.txt
```

### 2. 本地运行
```bash
# 启动桌面应用窗口
python app.py

# 仅启动本地 HTTP 服务（不自动弹出窗口）
python app.py --no-browser

# 运行内嵌服务健康与接口冒烟自检
python app.py --smoke-test
```

### 3. 运行测试
```bash
python -m unittest tests/test_app.py
```

### 4. 自行打包 Windows 单文件 `.exe`
```bash
python build_exe.py
```
打包完成后，独立可执行文件将生成在：
```text
dist/公考基本功刷题助手.exe
```
> 若希望减小体积并仅使用系统 Edge / Chrome 独立应用模式，可执行 `python build_exe.py --no-pywebview`。

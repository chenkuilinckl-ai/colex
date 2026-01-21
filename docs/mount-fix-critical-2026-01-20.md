# Docker 挂载问题紧急修复

**日期**: 2026-01-20
**严重性**: 🔴 Critical
**状态**: ✅ 已修复

---

## 问题描述

### 用户反馈
- 选择桌面作为工作空间
- AI 生成文档到 `/output/Anthropic_AI_Agent_Evals_Chinese.docx`
- 但桌面上找不到这个文件

### 根本原因

**旧的挂载配置**:
```typescript
const outputPath = join(app.getPath('userData'), 'output')
// 结果: /Users/houden/Library/Application Support/legal-cowork/output
```

**问题**:
- `/output` 挂载到应用数据目录，不在用户的工作空间
- 用户选择桌面作为工作空间，但 AI 生成的文件去了应用数据目录
- 用户完全看不到这些文件，体验很差！

---

## 修复方案

### 新的挂载逻辑

**修改**: `src/main/services/dockerController.ts`

```typescript
// 之前:
const outputPath = join(app.getPath('userData'), 'output')
// /Users/houden/Library/Application Support/legal-cowork/output

// 修复后:
const outputPath = join(projectPath, 'outfile')
// /Users/houden/Desktop/outfile (如果用户选择桌面)
```

### 三层文件空间 - 修正后

```
┌─────────────────────────────────────────────────────┐
│         用户选择的工作空间 (例如: 桌面)                │
│         /Users/houden/Desktop                       │
├─────────────────────────────────────────────────────┤
│                                                     │
│  📁 用户项目文件 (挂载到 /project)                   │
│  Desktop/                                           │
│  ├── document1.pdf                                 │
│  ├── project.docx                                  │
│  └── ...                                           │
│                                                     │
│  📤 交付物文件夹 (挂载到 /output)                    │
│  Desktop/outfile/                                  │
│  ├── Anthropic_AI_Agent_Evals_Chinese.docx        │
│  ├── report.pdf                                    │
│  └── ...                                           │
│                                                     │
└─────────────────────────────────────────────────────┘

容器内视图:
/project        → /Users/houden/Desktop
/project/outfile → /Users/houden/Desktop/outfile
/output         → /Users/houden/Desktop/outfile
/workspace      → 容器内部隔离
```

---

## 修复内容

### 1. **更新挂载路径** ✅

**文件**: `src/main/services/dockerController.ts`

```typescript
const outputPath = join(projectPath, 'outfile')
```

现在 `/output` 会挂载到用户工作空间的 `outfile` 子目录。

### 2. **更新 System Prompt** ✅

**文件**: `src/shared/constants/systemPrompts.ts`

新增说明:
```
## 3. Deliverables (/output)
- **Location on Host**: /project/outfile (user will see an "outfile" folder)
- **Example**: If user selected Desktop, /output/report.pdf → Desktop/outfile/report.pdf

**IMPORTANT**: Files in /output will appear in the "outfile" subfolder of the user's workspace.
```

### 3. **恢复已生成文件** ✅

已将之前生成的文件复制到桌面:
```bash
cp "/Users/houden/Library/Application Support/legal-cowork/output/Anthropic_AI_Agent_Evals_Chinese.docx" ~/Desktop/
```

---

## 使用说明

### 工作空间结构

当你选择桌面作为工作空间时:

```
Desktop/                          # 你选择的工作空间
├── your_files.pdf                # 你原有的文件
├── new_file.txt                  # AI 在 /project 中创建的文件
└── outfile/                      # AI 交付物文件夹 (自动创建)
    ├── report.docx               # AI 生成的报告
    ├── analysis.pdf              # AI 生成的分析
    └── ...
```

### AI 文件放置规则

| AI 操作 | 容器路径 | 实际位置 | 用途 |
|---------|---------|----------|------|
| 创建临时脚本 | `/workspace/script.py` | 容器内部 | 不可见，临时文件 |
| 修改项目文件 | `/project/README.md` | `Desktop/README.md` | 直接在工作空间 |
| 生成报告 | `/output/report.docx` | `Desktop/outfile/report.docx` | outfile 子目录 |

### 示例对话

**用户**: "分析这个数据并生成报告"

**AI 会这样做**:
1. 创建分析脚本: `/workspace/analyze.py` (你看不到，临时的)
2. 读取数据: `/project/data.csv` (你的桌面文件)
3. 生成报告: `/output/analysis_report.pdf`
   - 实际保存到: `Desktop/outfile/analysis_report.pdf`
   - 你可以直接在桌面的 outfile 文件夹中看到

---

## 测试验证

### 测试步骤

1. **重启应用并选择桌面**
   - 停止容器（如果在运行）
   - 选择桌面作为工作空间
   - 启动容器

2. **验证挂载**

   查看控制台日志，应该看到:
   ```
   [Docker] Creating container with mounts:
   [Docker]   - Project: /Users/houden/Desktop → /project
   [Docker]   - Output: /Users/houden/Desktop/outfile → /output
   ```

3. **测试文件生成**

   让 AI 生成一个测试文件:
   ```
   User: "创建一个测试文档到交付物，内容是 Hello World"
   ```

4. **验证文件出现**

   检查桌面:
   ```bash
   ls ~/Desktop/outfile/
   # 应该能看到 AI 生成的文件
   ```

---

## 旧文件位置

如果你之前生成过文件，它们在:
```
/Users/houden/Library/Application Support/legal-cowork/output/
```

**已复制到桌面的文件**:
- `Anthropic_AI_Agent_Evals_Chinese.docx` → `~/Desktop/`

**如果还有其他旧文件**:
```bash
# 查看所有旧文件
ls -la "/Users/houden/Library/Application Support/legal-cowork/output/"

# 复制所有旧文件到桌面
cp -r "/Users/houden/Library/Application Support/legal-cowork/output/"* ~/Desktop/old_output/
```

---

## 关键变化总结

| 项目 | 旧配置 | 新配置 |
|------|--------|--------|
| `/output` 挂载目标 | `~/Library/.../legal-cowork/output` | `{工作空间}/outfile` |
| 用户可见性 | ❌ 隐藏在应用数据目录 | ✅ 直接在工作空间 |
| 文件访问 | 需要手动查找 | 直接打开 outfile 文件夹 |
| 与项目关系 | 完全分离 | 在同一工作空间 |

---

## 后续改进建议

### 1. UI 提示
在应用中添加提示:
```
"交付物将保存到: {工作空间}/outfile"
```

### 2. 打开文件夹按钮
在 Deliverables 面板添加 "打开 outfile 文件夹" 按钮:
```typescript
const openOutfileFolder = () => {
  window.electronAPI.file.revealInFolder(outputPath)
}
```

### 3. 自动同步旧文件
首次启动时检测旧的 output 目录，提示用户迁移:
```
"检测到 {N} 个旧的交付物文件，是否迁移到新位置？"
```

---

## 故障排除

### 问题: outfile 文件夹没有创建

**检查**:
```bash
# 检查容器挂载
docker inspect legal-cowork-sandbox | grep -A 5 Binds

# 应该看到类似:
# "/Users/houden/Desktop/outfile:/output:rw"
```

**解决**:
```bash
# 删除容器重建
docker stop legal-cowork-sandbox
docker rm legal-cowork-sandbox
# 重启应用
```

### 问题: 文件没有出现在 outfile

**检查**:
1. 查看容器内部:
   ```bash
   docker exec legal-cowork-sandbox ls -la /output
   ```

2. 验证挂载:
   ```bash
   docker exec legal-cowork-sandbox touch /output/test.txt
   # 然后检查
   ls ~/Desktop/outfile/test.txt
   ```

---

## 完成清单

- [x] 修改 `dockerController.ts` - outputPath 指向工作空间子目录
- [x] 更新 `systemPrompts.ts` - 告知 AI 新的文件路径
- [x] 删除旧容器 - 确保下次启动使用新配置
- [x] 恢复已生成文件 - 复制到用户桌面
- [x] 创建修复文档 - 说明问题和解决方案

---

## 结语

**修复前**:
```
AI: "文件已生成: /output/report.docx"
用户: "在哪？我找不到啊！" 😡
```

**修复后**:
```
AI: "文件已生成: /output/report.docx"
用户: "在桌面 outfile 文件夹里，看到了！" 😊
```

**现在重启应用，选择桌面作为工作空间，AI 生成的所有交付物都会出现在 `Desktop/outfile/` 文件夹中！** 🎉

---

**已生成的文件**: `Anthropic_AI_Agent_Evals_Chinese.docx` 现在在你的桌面上了！

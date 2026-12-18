# Release guide / 发布说明

## GitHub and local installation

1. Use Node 22+ and Python 3.10+. Run `npm ci`, `npm test`, then `npm run package`. Check the VSIX in a clean VS Code profile. Do not commit logs, private designs, credentials or benchmark inputs.
2. Tag a tested commit with `v` followed by the package version. Attach `routing-lab.vsix` and its SHA-256 digest to a GitHub release. The standalone package uses the local development ID `local-eda.openroad-routing-studio`.
3. GitHub releases and Marketplace listings are independent. Verify each download separately.

## Visual Studio Marketplace

1. Sign in to [Manage publishers](https://marketplace.visualstudio.com/manage) with Microsoft and select or create a publisher. Use your actual publisher **ID**, not its display name.
2. Under **Trusted Publishing**, create a policy with owner `VVzhong`, repository `Routing-Lab`, workflow `publish.yml` and an empty environment. Use your own owner and repository if you forked this project.
3. Go to [Actions → Publish to Marketplace](https://github.com/VVzhong/Routing-Lab/actions/workflows/publish.yml) → **Run workflow** on main. Enter the publisher ID and the exact tag from the tested release, for example `v3.1.0`. The job checks the tag against main, runs tests, changes the publisher **only in the build**, packages and submits that VSIX using OIDC. The workflow never runs on push or on pull requests.
4. Verify the listing in Marketplace and install `<your-id>.openroad-routing-studio`. If your publisher ID differs from `local-eda`, disable or remove the local extension before enabling the published one to avoid duplicate commands. Its settings and history will be separate.
5. For manual upload instead, in a clean checkout set the publisher in package.json, run `npm ci`, `npm test`, `npm run package`, and upload the new VSIX from the publisher portal. [Microsoft instructions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension).

## 中文步骤

1. 登录 [微软发布者后台](https://marketplace.visualstudio.com/manage)，选择或创建发布者，记下 **ID**。名称和 ID 不是同一项。
2. 打开 **Trusted Publishing**，创建策略：Owner 填 `VVzhong`，Repository 填 `Routing-Lab`，Workflow 填 `publish.yml`，Environment 留空。使用自己 fork 的仓库时改为相应的账号和仓库名。
3. 打开 [GitHub 发布任务](https://github.com/VVzhong/Routing-Lab/actions/workflows/publish.yml)，点 **Run workflow**，选择 main，输入自己的发布者 ID 和已测试的版本标签（如 `v3.1.0`）。该任务只在手动触发时发布，自动检查版本、测试、用指定 ID 打包并提交到微软市场，无需在仓库存放令牌。
4. 在微软后台检查审核状态，发布后搜索完整插件 ID。若与独立安装包 ID 不同，请先禁用旧插件，避免两者注册相同命令。不同 ID 的历史记录单独保存。

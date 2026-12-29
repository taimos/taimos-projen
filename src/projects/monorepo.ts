import { github, javascript, typescript, YamlFile } from 'projen';
import { GitHubAssignApprover } from 'projen-pipelines';
import { GitHubAmplifyDeploy, GitHubAmplifyDeployOptions, GitHubProductionRelease, GitHubProductionReleaseOptions, GitHooks, GitHooksOptions, Gitleaks, GitleaksOptions } from '../components';

/**
 * The frontend framework an Amplify Hosting application is built with.
 *
 * Selects sensible defaults for the build command, artifact directory and
 * cache paths in the generated `amplify.yml`.
 */
export enum MonorepoAmplifyFramework {
  /** A Next.js app — artifacts in `<appRoot>/.next`, built via `run build`. */
  NEXTJS = 'nextjs',
  /** An Angular app — artifacts in `<appRoot>/dist/<filter>/browser`, built via `run build:${BUILD_ENV}`. */
  ANGULAR = 'angular',
}

/**
 * One AWS Amplify Hosting application served from a workspace package.
 *
 * Renders a single entry under `applications:` in the generated `amplify.yml`.
 * Amplify does not auto-detect PNPM workspaces, so the generated build spec
 * runs `corepack enable` + a root `pnpm install` and pre-builds any shared
 * packages before building the app from its `appRoot` (see ADR-0002).
 */
export interface MonorepoAmplifyApp {
  /**
   * The package path that is the Amplify app root, e.g. `packages/frontend`.
   */
  readonly appRoot: string;

  /**
   * The frontend framework, used to pick build/artifact/cache defaults.
   */
  readonly framework: MonorepoAmplifyFramework;

  /**
   * The pnpm package name to build, used as the `--filter` target,
   * e.g. `deploymon-frontend` or `radball-digital-portal`.
   */
  readonly buildFilter: string;

  /**
   * Workspace packages to build before the app, as `--filter` targets.
   *
   * Typically the shared API package the app consumes via `workspace:*`,
   * e.g. `['@taimos/deploymon-api']`.
   *
   * @default []
   */
  readonly preBuildFilters?: string[];

  /**
   * Override the build command run in the Amplify `build` phase.
   *
   * @default - `pnpm --filter <buildFilter> run build` for Next.js, or
   * `pnpm --filter <buildFilter> run build:${BUILD_ENV}` for Angular.
   */
  readonly buildCommand?: string;

  /**
   * Override the artifact base directory.
   *
   * @default - `<appRoot>/.next` for Next.js, or
   * `<appRoot>/dist/<buildFilter>/browser` for Angular.
   */
  readonly artifactBaseDirectory?: string;

  /**
   * Override the Amplify build cache paths.
   *
   * @default - `node_modules/**` plus the framework build cache
   * (`<appRoot>/.next/cache/**` or `<appRoot>/.angular/cache/**`).
   */
  readonly cachePaths?: string[];

  /**
   * pnpm `--filter` expression for the scoped install in the preBuild phase.
   *
   * The trailing `...` syntax pulls in the app's transitive workspace
   * dependencies (e.g. a shared API package) but excludes unrelated packages,
   * avoiding concurrent `projen/node_modules` rename races under the hoisted
   * linker.
   *
   * @default `${buildFilter}...`
   */
  readonly installFilter?: string;

  /**
   * Full override of the install command in the preBuild phase.
   *
   * When set, `installFilter` is ignored and this string is emitted verbatim.
   * Use this as an escape hatch when the default scoped install is insufficient.
   *
   * @default - `pnpm install --frozen-lockfile --node-linker hoisted --filter "<installFilter>"`
   */
  readonly installCommand?: string;
}

/**
 * PNPM workspace tuning for the generated `pnpm-workspace.yaml`.
 */
export interface MonorepoWorkspaceOptions {
  /**
   * The workspace package globs.
   *
   * @default ['packages/*']
   */
  readonly packages?: string[];

  /**
   * Version overrides forced across the whole workspace
   * (the `overrides:` field). Omitted from the file when empty.
   *
   * @default {}
   */
  readonly overrides?: { [name: string]: string };

  /**
   * Dependencies allowed to run install/build scripts. pnpm >= 10 blocks these
   * by default. The list populates both `allowBuilds` and
   * `onlyBuiltDependencies` so pnpm does not treat `node_modules` as stale.
   *
   * @default ['@aws-amplify/cli', 'esbuild', 'sharp', 'unrs-resolver']
   */
  readonly allowedBuilds?: string[];

  /**
   * Minimum age in minutes a published version must have before it may be
   * installed (`minimumReleaseAge`).
   *
   * @default 2880 // 2 days
   */
  readonly minimumReleaseAge?: number;

  /**
   * Packages exempt from `minimumReleaseAge` so our own tooling can update
   * without the cooldown. MERGED on top of the built-in defaults
   * (`projen-pipelines`, `cdk-serverless`, `@taimos/projen`, `projen`) and
   * deduped — supplying this does not drop the tooling exemptions.
   *
   * @default [] // merged with DEFAULT_RELEASE_AGE_EXCLUDE
   */
  readonly minimumReleaseAgeExclude?: string[];
}

/**
 * One author-to-approvers routing rule for the PR approver assignment.
 */
export interface MonorepoApproverMapping {
  /**
   * The GitHub username opening the PR.
   */
  readonly author: string;

  /**
   * The GitHub usernames assigned to review when `author` opens a PR.
   */
  readonly approvers: string[];
}

export interface MonorepoProjectOptions extends typescript.TypeScriptProjectOptions {
  /**
   * The pnpm version pinned for the workspace and CI.
   *
   * @default '10.33.0'
   */
  readonly pnpmWorkspaceVersion?: string;

  /**
   * The Node.js version used in the generated build workflow.
   *
   * @default '22'
   */
  readonly nodeVersion?: string;

  /**
   * PNPM workspace tuning for the generated `pnpm-workspace.yaml`.
   */
  readonly workspaceOptions?: MonorepoWorkspaceOptions;

  /**
   * Whether to add `cdk-serverless` as a workspace dev dependency.
   *
   * @default false
   */
  readonly cdkServerless?: boolean;

  /**
   * Whether to assign PR approvers via `GitHubAssignApprover`.
   *
   * @default true
   */
  readonly assignApprover?: boolean;

  /**
   * Author-to-approvers routing for the PR approver assignment.
   * Only used when `assignApprover` is enabled.
   *
   * @default - hoegertn and hoegerma review each other
   */
  readonly approverMapping?: MonorepoApproverMapping[];

  /**
   * Approvers assigned when no author-specific mapping matches.
   * Only used when `assignApprover` is enabled.
   *
   * @default ['hoegertn', 'hoegerma']
   */
  readonly defaultApprovers?: string[];

  /**
   * The GitHub usernames assigned to PRs opened by bots. PRs opened by humans
   * are never assigned. Set to an empty list to disable.
   * Only used when `assignApprover` is enabled.
   *
   * @default ['hoegerma', 'hoegertn']
   */
  readonly botAssignees?: string[];

  /**
   * Whether the unified build workflow also runs a separate `pnpm -r run test`
   * step.
   *
   * Each projen sub-project's own `build` task already runs its `test` sub-task
   * (pre-compile → compile → post-compile → test → package), so `pnpm -r run
   * build` already runs every projen package's jest + eslint. Enabling this adds
   * a second full run — including the expensive CDK synths — roughly doubling CI.
   *
   * Caveat: with this off, a hand-managed (non-projen) package is only tested in
   * CI if its own `build` script runs its checks (e.g. `tsc && jest`,
   * `eslint . && vitest run && next build`). Make each hand-managed package's
   * build self-contain its verification so `pnpm -r run build` stays the single
   * gate.
   *
   * @default false
   */
  readonly runTestsInBuild?: boolean;

  /**
   * AWS Amplify Hosting applications. When set, an `amplify.yml` is generated
   * with one entry per app. When omitted, no `amplify.yml` is created.
   *
   * @default []
   */
  readonly amplifyApps?: MonorepoAmplifyApp[];

  /**
   * Whether to add a manual "Production Release" workflow that promotes a branch
   * to the production branch (see `GitHubProductionRelease`).
   *
   * @default false
   */
  readonly productionRelease?: boolean;

  /**
   * Options for the production release workflow. Only used when
   * `productionRelease` is enabled.
   *
   * @default - promote `main` to a `production` branch
   */
  readonly productionReleaseOptions?: GitHubProductionReleaseOptions;

  /**
   * Whether to add gitleaks secret-scanning: a `.gitleaks.toml` config plus a
   * pull-request workflow that scans the full git history (see `Gitleaks`).
   *
   * @default false
   */
  readonly gitleaks?: boolean;

  /**
   * Options for the gitleaks component. Only used when `gitleaks` is enabled.
   *
   * @default - extend the default ruleset, no extra allowlists
   */
  readonly gitleaksOptions?: GitleaksOptions;

  /**
   * Whether to add local git hooks managed by Lefthook: a `lefthook.yml`, a
   * root `prepare` script and a pinned `lefthook` devDependency (see `GitHooks`).
   *
   * @default false
   */
  readonly gitHooks?: boolean;

  /**
   * Options for the git hooks component. Only used when `gitHooks` is enabled.
   *
   * @default - all checks enabled, first-commit types feat, fix, chore, docs, ci, spec
   */
  readonly gitHooksOptions?: GitHooksOptions;

  /**
   * Drive Amplify Hosting builds from GitHub Actions instead of Amplify's own
   * auto-build, so an app only rebuilds when the packages it is built from
   * actually changed (see `GitHubAmplifyDeploy`).
   *
   * Setting this generates one deploy workflow per listed app. The project's
   * CDK app must disable `autoBuild` on the tracked branches and provide the
   * app-id parameters and build-trigger role the workflows expect.
   *
   * @default - Amplify's own auto-build is left in place
   */
  readonly amplifyDeployOptions?: GitHubAmplifyDeployOptions;
}

/**
 * Private PNPM-workspace monorepo root, following Taimos ADR-0002.
 *
 * The root only orchestrates the workspace — building, testing and linting are
 * delegated to the workspace packages via `pnpm -r`. This project generates the
 * `pnpm-workspace.yaml`, the root convenience scripts, a unified PR build
 * workflow and (optionally) an Amplify Hosting build spec. The projen-managed
 * sub-projects (api, backend, infra) are added with the `parent`/`outdir`
 * pattern in the consuming `.projenrc.ts`; plain workspace packages (e.g.
 * Next.js apps) are picked up by the `packages/*` glob.
 *
 * @pjid taimos-monorepo
 */
export class MonorepoProject extends typescript.TypeScriptProject {

  /**
   * Packages exempt from `minimumReleaseAge` by default so our own build tooling
   * can update without the cooldown. A consumer's
   * `workspaceOptions.minimumReleaseAgeExclude` is merged on top of this list.
   */
  public static readonly DEFAULT_RELEASE_AGE_EXCLUDE: string[] = [
    'projen-pipelines',
    'cdk-serverless',
    '@taimos/projen',
    'projen',
  ];

  /** The generated `pnpm-workspace.yaml`. */
  public readonly workspaceFile: YamlFile;

  /** The unified PR build workflow. */
  public readonly prBuildWorkflow: github.GithubWorkflow;

  /** The generated `amplify.yml`, if any Amplify apps were configured. */
  public readonly amplifyFile?: YamlFile;

  /** The PR approver assignment, if enabled. */
  public readonly assignApprover?: GitHubAssignApprover;

  /** The production release workflow, if enabled. */
  public readonly productionRelease?: GitHubProductionRelease;

  /** The Amplify deploy workflows, when `amplifyDeployOptions` is set. */
  public readonly amplifyDeploy?: GitHubAmplifyDeploy;

  /** The gitleaks secret-scanning component, if enabled. */
  public readonly gitleaks?: Gitleaks;

  /** The Lefthook git hooks component, if enabled. */
  public readonly gitHooks?: GitHooks;

  /** The default release branch (promoted by the production release workflow). */
  public readonly defaultReleaseBranch: string;

  constructor(options: MonorepoProjectOptions) {
    const pnpmVersion = options.pnpmWorkspaceVersion ?? '10.33.0';

    // PNPM workspace tuning — mapped onto projen's native `pnpm-workspace.yaml`
    // support (projen >= 0.101) through `allowScripts` + `pnpmOptions` below,
    // rather than hand-rolling the YAML file.
    const ws = options.workspaceOptions ?? {};
    const allowedBuilds = ws.allowedBuilds ?? ['@aws-amplify/cli', 'esbuild', 'sharp', 'unrs-resolver'];

    // Packages exempt from `minimumReleaseAge` so our own build tooling can
    // update without the cooldown. `projen` is included because `@taimos/projen`
    // pins a projen floor, so the two must move in lockstep. A consumer-supplied
    // list MERGES with these defaults (deduped) rather than replacing them, so
    // adding one package does not silently drop the tooling exemptions.
    const releaseAgeExclude = Array.from(new Set([
      ...MonorepoProject.DEFAULT_RELEASE_AGE_EXCLUDE,
      ...(ws.minimumReleaseAgeExclude ?? []),
    ]));

    super({
      licensed: false,
      release: false,
      depsUpgrade: false,
      // The root only orchestrates the workspace — no app code lives here.
      jest: false,
      eslint: false,
      sampleCode: false,
      // CI is the single hand-rolled workflow below that delegates to packages.
      buildWorkflow: false,
      ...options,
      // Forced — defining what a Taimos monorepo root is.
      packageManager: javascript.NodePackageManager.PNPM,
      pnpmVersion,
      // Native pnpm-workspace.yaml (projen >= 0.101). `allowScripts` renders the
      // build allowlist into `onlyBuiltDependencies`; the remaining tuning maps
      // onto `workspaceYamlOptions`. Any consumer-supplied `pnpmOptions` are
      // merged in and win over our defaults.
      allowScripts: allowedBuilds,
      pnpmOptions: {
        ...options.pnpmOptions,
        workspaceYamlOptions: {
          // pnpm 11 replaced `onlyBuiltDependencies` (which `allowScripts`
          // renders) with `allowBuilds`, and reads only the latter — a pnpm 11
          // install otherwise aborts with ERR_PNPM_IGNORED_BUILDS. pnpm 10 reads
          // only `onlyBuiltDependencies`. Emit both so the same workspace file
          // works on either, whatever `pnpmVersion` a consumer pins.
          allowBuilds: Object.fromEntries(allowedBuilds.map((pkg) => [pkg, true])),
          packages: ws.packages ?? ['packages/*'],
          minimumReleaseAge: ws.minimumReleaseAge ?? 2880, // 2 days in minutes
          minimumReleaseAgeExclude: releaseAgeExclude,
          ...(ws.overrides && Object.keys(ws.overrides).length > 0 ? { overrides: ws.overrides } : {}),
          ...options.pnpmOptions?.workspaceYamlOptions,
        },
      },
      projenrcTs: true,
      github: true,
      githubOptions: {
        projenCredentials: github.GithubCredentials.fromApp(),
        mergify: false,
        mergeQueue: true,
        ...options.githubOptions,
        mergeQueueOptions: {
          autoQueue: true,
          ...options.githubOptions?.mergeQueueOptions,
        },
        pullRequestLintOptions: {
          ...options.githubOptions?.pullRequestLintOptions,
          semanticTitleOptions: {
            ...options.githubOptions?.pullRequestLintOptions?.semanticTitleOptions,
            // Fixed allowed PR title types for a Taimos monorepo.
            types: ['feat', 'fix', 'chore', 'docs', 'spec', 'ci'],
          },
        },
      },
      devDeps: [
        '@taimos/projen',
        'projen-pipelines',
        ...(options.cdkServerless ?? false ? ['cdk-serverless'] : []),
        ...options.devDeps ?? [],
      ],
    });

    // Private workspace root — never published, resolves packages locally.
    this.package.addField('private', true);

    this.defaultReleaseBranch = options.defaultReleaseBranch ?? 'main';

    // PR approver routing.
    if (options.assignApprover ?? true) {
      this.assignApprover = new GitHubAssignApprover(this, {
        approverMapping: options.approverMapping ?? [
          { author: 'hoegertn', approvers: ['hoegerma'] },
          { author: 'hoegerma', approvers: ['hoegertn'] },
        ],
        defaultApprovers: options.defaultApprovers ?? ['hoegertn', 'hoegerma'],
        botAssignees: options.botAssignees ?? ['hoegerma', 'hoegertn'],
      });
    }

    // Manual production release — promotes a branch to the production branch.
    if (options.amplifyDeployOptions) {
      this.amplifyDeploy = new GitHubAmplifyDeploy(this, options.amplifyDeployOptions);
    }

    if (options.productionRelease ?? false) {
      this.productionRelease = new GitHubProductionRelease(this, options.productionReleaseOptions);
    }

    // gitleaks secret-scanning: .gitleaks.toml + a PR workflow scanning history.
    if (options.gitleaks ?? false) {
      this.gitleaks = new Gitleaks(this, options.gitleaksOptions);
    }

    // Local git hooks (ADR-0013): lefthook.yml + prepare script.
    if (options.gitHooks ?? false) {
      this.gitHooks = new GitHooks(this, {
        defaultBranch: options.defaultReleaseBranch,
        ...options.gitHooksOptions,
      });
    }

    // The projenrc is split into modules under .projen/ — make them part of the
    // dev tsconfig so the IDE and ts-node type-check them.
    this.tsconfigDev?.addInclude('.projen/*.ts');

    // projen's NodePackage generates `pnpm-workspace.yaml` natively (projen >=
    // 0.101), configured via the `pnpmOptions`/`allowScripts` passed to super().
    // Expose the generated file so consumers can further customize it.
    this.workspaceFile = this.tryFindObjectFile('pnpm-workspace.yaml') as YamlFile;

    // Convenience root scripts delegate to the workspace.
    const rootPkg = this.tryFindObjectFile('package.json')!;
    rootPkg.addOverride('scripts.build', 'pnpm -r run build');
    rootPkg.addOverride('scripts.test', 'pnpm -r run test');
    rootPkg.addOverride('scripts.lint', 'pnpm -r run eslint');

    // Unified PR build workflow — builds (and optionally tests) every workspace
    // package in dependency order.
    const nodeVersion = options.nodeVersion ?? '22';
    const buildSteps: github.workflows.JobStep[] = [
      { name: 'Checkout', uses: 'actions/checkout@v4' },
      { name: 'Setup pnpm', uses: 'pnpm/action-setup@v4', with: { version: pnpmVersion } },
      {
        name: 'Setup Node.js',
        uses: 'actions/setup-node@v4',
        with: { 'node-version': nodeVersion, 'cache': 'pnpm' },
      },
      { name: 'Install', run: 'pnpm install --frozen-lockfile' },
      { name: 'Build', run: 'pnpm -r run build' },
    ];
    if (options.runTestsInBuild ?? false) {
      buildSteps.push({ name: 'Test', run: 'pnpm -r run test' });
    }
    // Path filter: only trigger builds when workspace package files or
    // build-relevant root configuration changes. Changes to specs or docs
    // alone should not trigger a new build.
    const workspacePackages = ws.packages ?? ['packages/*'];
    const buildPaths: string[] = [
      // Workspace package source files.
      ...workspacePackages.map((pkg) => `${pkg}/**`),
      // Dependency lock & workspace configuration.
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      // Root package.json (scripts, devDeps, engines).
      'package.json',
      // Projen configuration — regenerates project files.
      '.projenrc.ts',
      '.projenrc.js',
      '.projen/**',
      // Shared TypeScript configuration.
      'tsconfig.json',
      'tsconfig.*.json',
      // The build workflow itself.
      '.github/workflows/build.yml',
      // Shared lint configuration.
      '.eslintrc.*',
      'eslint.config.*',
    ];

    this.prBuildWorkflow = new github.GithubWorkflow(this.github!, 'build');
    this.prBuildWorkflow.on({
      pullRequest: { paths: buildPaths },
      push: { branches: ['main'], paths: buildPaths },
      workflowDispatch: {},
    });
    this.prBuildWorkflow.addJob('build', {
      runsOn: ['ubuntu-latest'],
      permissions: { contents: github.workflows.JobPermission.READ },
      steps: buildSteps,
    });

    // AWS Amplify Hosting build spec. PNPM workspaces are not auto-detected by
    // Amplify, so each app installs at the repo root, pre-builds its shared
    // packages, then builds from its appRoot (see ADR-0002).
    if (options.amplifyApps && options.amplifyApps.length > 0) {
      this.amplifyFile = new YamlFile(this, 'amplify.yml', {
        obj: {
          version: 1,
          applications: options.amplifyApps.map((app) => this.renderAmplifyApp(app)),
        },
      });
    }
  }

  private renderAmplifyApp(app: MonorepoAmplifyApp) {
    const angular = app.framework === MonorepoAmplifyFramework.ANGULAR;
    // Scope the install to the app's dependency closure to avoid concurrent
    // projen/node_modules rename races under the hoisted linker (see #372).
    const filter = app.installFilter ?? `${app.buildFilter}...`;
    const installCommand = app.installCommand
      ?? `pnpm install --frozen-lockfile --node-linker hoisted --filter "${filter}"`;
    const preBuild = [
      'corepack enable',
      installCommand,
      ...(app.preBuildFilters ?? []).map((f) => `pnpm --filter ${f} run build`),
    ];
    // BUILD_ENV (dev|prod) is provided as an Amplify environment variable.
    const buildCommand = app.buildCommand ?? (angular
      ? `pnpm --filter ${app.buildFilter} run build:\${BUILD_ENV}`
      : `pnpm --filter ${app.buildFilter} run build`);
    const baseDirectory = app.artifactBaseDirectory ?? (angular
      ? `${app.appRoot}/dist/${app.buildFilter}/browser`
      : `${app.appRoot}/.next`);
    const cachePaths = app.cachePaths ?? [
      'node_modules/**/*',
      angular ? `${app.appRoot}/.angular/cache/**/*` : `${app.appRoot}/.next/cache/**/*`,
    ];
    return {
      appRoot: app.appRoot,
      frontend: {
        // Install/build from the monorepo root so the workspace root
        // package.json and pnpm-lock.yaml are available.
        buildPath: '/',
        phases: {
          preBuild: { commands: preBuild },
          build: { commands: [buildCommand] },
        },
        artifacts: { baseDirectory, files: ['**/*'] },
        cache: { paths: cachePaths },
      },
    };
  }
}

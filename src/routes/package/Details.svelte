<script lang="ts">
  import CopyButton from '#lib/components/CopyButton.svelte';
  import Interchange from '#lib/components/Interchange.svelte';
  import SourceState from '#lib/components/SourceState.svelte';
  import type { Ecosystem } from '#lib/ecosystems.ts';
  import { formatDate, plural } from '#lib/format.ts';
  import { purlFor } from '#lib/packages/identify.ts';
  import { details, lookup, type Lookup, type PackageInfo } from '#lib/packages/registry.ts';
  import { scrollable } from '#lib/scrollable.ts';
  import { isPrerelease, sameVersion, schemes } from '#lib/versions/schemes.ts';

  let {
    ecosystem,
    name,
    version,
    via
  }: { ecosystem: Ecosystem; name: string; version?: string; via: string } = $props();

  let result = $state<Lookup>();
  let info = $state<PackageInfo>();
  let gap = $state<string>();
  let attempt = $state(0);
  let showAll = $state(false);
  const shown = 20;

  // only the newest lookup gets to write, and it starts from a clean slate
  $effect(() => {
    void attempt;
    let live = true;
    [result, info, gap] = [undefined, undefined, undefined];
    lookup(ecosystem, name).then(async (answer) => {
      if (!live) return;
      result = answer;
      if (answer.status !== 'ok') return;
      const enriched = await details(ecosystem, answer.data);
      if (live) [info, gap] = [enriched.info, enriched.gap];
    });
    return () => (live = false);
  });

  const scheme = $derived(schemes[ecosystem.scheme]);
  const problem = $derived(ecosystem.check(name));
  const canonical = $derived(info?.name ?? name);
  const purl = $derived(purlFor(ecosystem, name));
  const pinned = $derived(version ?? info?.latest);
  const pinnedPurl = $derived(pinned ? purlFor(ecosystem, name, pinned) : null);
  const unpublished = $derived(
    version &&
      info &&
      !info.releases.some((release) => sameVersion(scheme, release.version, version))
  );
  const latest = $derived(info?.releases.find((release) => release.version === info?.latest));
  const prerelease = $derived(!!info?.latest && isPrerelease(scheme, info.latest));
  const stable = $derived(
    prerelease
      ? info?.releases.find(
          (release) =>
            !release.pulled &&
            scheme.clean(release.version) &&
            !isPrerelease(scheme, release.version)
        )
      : undefined
  );
  const releases = $derived(info ? (showAll ? info.releases : info.releases.slice(0, shown)) : []);
  const advisories = $derived(
    `https://github.com/advisories?query=${encodeURIComponent(`ecosystem:${ecosystem.id} ${canonical}`)}`
  );
  const osv = $derived(
    `https://osv.dev/list?ecosystem=${encodeURIComponent(ecosystem.osv)}&q=${encodeURIComponent(canonical)}`
  );
  const source = $derived(
    ecosystem.depsDev ? 'deps.dev' : ecosystem.registry === 'pub' ? 'pub.dev' : 'hex.pm'
  );
</script>

<article class="details panel">
  <header>
    <h2><code>{canonical}</code></h2>
    <p class="via">{ecosystem.name} package{via ? `, going by the ${via}` : ''}</p>
  </header>

  {#if problem}
    <p class="problem {problem.level}" role="status">{problem.message}</p>
  {/if}
  {#if unpublished}
    <p class="problem" role="status">
      {source} has no record of {version} ever being released, so check the version.
    </p>
  {/if}

  <dl class="facts">
    {#if purl}
      <dt>Package URL</dt>
      <dd class="copyable">
        <code>{purl}</code><CopyButton text={purl} what="package URL" compact />
      </dd>
    {/if}
    {#if pinnedPurl && pinnedPurl !== purl}
      <dt>Pinned to {pinned}</dt>
      <dd class="copyable">
        <code>{pinnedPurl}</code><CopyButton text={pinnedPurl} what="pinned package URL" compact />
      </dd>
    {/if}
    {#if info}
      {#if info.latest}
        <dt>Latest</dt>
        <dd>
          <code>{info.latest}</code>{#if latest?.published}, released {formatDate(
              latest.published
            )}{/if}{#if prerelease}, but that's a pre-release{#if stable}. The newest stable one is <code>
                {stable.version}
              </code>{/if}{/if}
        </dd>
      {/if}
      {#if info.licenses}
        <dt>Licence</dt>
        <dd>{info.licenses.join(', ') || 'None declared'}</dd>
      {/if}
      {#if info.repo}
        <dt>Repository</dt>
        <dd>
          <a href={info.repo} target="_blank" rel="external">
            {info.repo.replace(/^https?:\/\//, '')}
          </a>
        </dd>
      {:else if !gap}
        <dt>Repository</dt>
        <dd>None listed</dd>
      {/if}
      {#if info.homepage && info.homepage !== info.repo}
        <dt>Homepage</dt>
        <dd>
          <a href={info.homepage} target="_blank" rel="external">
            {info.homepage.replace(/^https?:\/\//, '')}
          </a>
        </dd>
      {/if}
    {/if}
    <dt>Registry</dt>
    <dd>
      <a href={ecosystem.page(canonical)} target="_blank" rel="external">
        {ecosystem.page(canonical).replace(/^https?:\/\//, '')}
      </a>
    </dd>
  </dl>

  {#if gap}
    <p class="problem" role="status">
      {gap}
      <button type="button" class="button" onclick={() => attempt++}>Try again</button>
    </p>
  {/if}

  <Interchange
    links={[
      {
        href: `/versions?ecosystem=${ecosystem.id}&package=${encodeURIComponent(canonical)}`,
        label: 'Version range builder'
      }
    ]}
  />
  <p class="external">
    Advisories for it on <a href={advisories} target="_blank" rel="external">GitHub</a> and
    <a href={osv} target="_blank" rel="external">OSV</a>
  </p>

  {#if result?.status === 'unsupported'}
    <p class="note">{result.reason}</p>
  {:else if result?.status !== 'ok'}
    <SourceState
      {source}
      outcome={result}
      missing="doesn't know a {ecosystem.name} package called {name}, so check the spelling"
      retry={() => attempt++}
    />
  {:else if info}
    <section class="releases" aria-label="Releases">
      <h3 class="label">{plural(info.releases.length, 'release')}, newest first</h3>
      <div class="scroll" {@attach scrollable}>
        <table>
          <thead>
            <tr>
              <th scope="col">Version</th><th scope="col">Released</th><th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            {#each releases as release (release.version)}
              <tr>
                <td><code>{release.version}</code></td>
                <td>{formatDate(release.published) || 'Unknown'}</td>
                <td>
                  {[
                    release.version === info.latest && 'latest',
                    release.deprecated && 'deprecated',
                    release.pulled
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if info.releases.length > shown}
        <button type="button" class="button" onclick={() => (showAll = !showAll)}>
          {showAll
            ? `Just the newest ${shown}`
            : `Show all ${plural(info.releases.length, 'release')}`}
        </button>
      {/if}
      <p class="note">
        From <a href={info.source.url} target="_blank" rel="external">{info.source.name}</a>.
      </p>
    </section>
  {/if}
</article>

<style>
  .details {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);

    & h2 {
      font-size: var(--text-lg);
      overflow-wrap: anywhere;
    }
  }

  .via,
  .note,
  .external {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .problem {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border: var(--hairline) solid var(--warn);
    border-radius: var(--radius);
    background: var(--warn-soft);
    font-size: var(--text-sm);

    &.error {
      border-color: var(--bad);
      background: var(--bad-soft);
    }
  }

  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-1) var(--space-4);
    margin: 0;
    font-size: var(--text-sm);

    & dt {
      color: var(--text-muted);
    }

    & dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  }

  .copyable {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .releases {
    display: grid;
    justify-items: start;
    gap: var(--space-2);

    & .scroll {
      justify-self: stretch;
    }
  }

  @media (max-width: 30rem) {
    .facts {
      grid-template-columns: 1fr;

      & dd {
        margin-bottom: var(--space-2);
      }
    }
  }
</style>

// Reads public profile data from the GitHub GraphQL API.
const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

const QUERY = `query($login: String!) {
  user(login: $login) {
    bio
    location
    avatarUrl(size: 460)
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
    repositories(first: 100, privacy: PUBLIC, ownerAffiliations: OWNER) {
      nodes {
        name
        description
        isFork
        pushedAt
        primaryLanguage { name }
        languages(first: 30, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
      }
    }
  }
}`;

export async function fetchData(login, token) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': login },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}: ${await res.text()}`);
  const { data, errors } = await res.json();
  if (errors?.length || !data?.user) throw new Error(`GitHub API error: ${JSON.stringify(errors)}`);

  const u = data.user;
  const avatar = await fetch(u.avatarUrl);
  if (!avatar.ok) throw new Error(`Avatar download answered ${avatar.status}`);

  return {
    bio: u.bio ?? '',
    location: u.location ?? '',
    avatar: Buffer.from(await avatar.arrayBuffer()),
    total: u.contributionsCollection.contributionCalendar.totalContributions,
    days: u.contributionsCollection.contributionCalendar.weeks.flatMap((w) =>
      w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: LEVEL[d.contributionLevel] }))),
    repos: u.repositories.nodes.filter((r) => !r.isFork).map((r) => ({
      name: r.name,
      description: r.description ?? '',
      pushedAt: r.pushedAt,
      language: r.primaryLanguage?.name ?? '',
      languages: Object.fromEntries(r.languages.edges.map((e) => [e.node.name, e.size])),
    })),
  };
}

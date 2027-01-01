// Genres that have another name in the app than in the tags on the server. If one is renamed in the tags
// too, it has to be taken out here, or the server is asked for a genre that it no longer has.
const NAMES = new Map([['Punk / Post-Punk / Hardcore', 'Punk']]);
const SERVER_NAMES = new Map([...NAMES].map(([serverName, name]) => [name, serverName]));

export const toGenreName = (serverName: string) => NAMES.get(serverName) ?? serverName;

export const toServerGenreName = (name: string) => SERVER_NAMES.get(name) ?? name;

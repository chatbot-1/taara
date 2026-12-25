// The website is useless without the address of its server, so stop here rather than publish a broken one.
if (!/^https:\/\/[^/]+\/*$/.test(process.env.EXPO_PUBLIC_SERVER_URL ?? '')) {
  console.error('Set EXPO_PUBLIC_SERVER_URL to the address of the Taara server, for example https://taara.onrender.com');
  process.exit(1);
}

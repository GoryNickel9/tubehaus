// An explicit original selection clears the preference. Never auto-select a description.
export function preferredAudio(options, language) {
  return (language && options.find((o) => o.lang.split("-")[0] === language.split("-")[0] && !o.desc && !o.orig)) ||
    options.find((o) => o.orig);
}

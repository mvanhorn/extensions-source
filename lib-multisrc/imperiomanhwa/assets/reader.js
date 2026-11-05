// Open the chapter's sealed pages with the site's own reader module
async (input) => {
    let challenge = null;
    window.turnstile = {
        render: (el, options) => {
            if (input.token) {
                setTimeout(() => options.callback(input.token));
            } else {
                challenge = { sitekey: options.sitekey, action: options.action, cdata: options.cData };
                setTimeout(() => options["error-callback"]());
            }
            return "shim";
        },
        remove: () => {},
    };

    const entry = await import(input.entry);
    let reader = Object.values(entry).find(
        (it) => it && typeof it.openReader === "function" && typeof it.fetchManifest === "function",
    );
    // Separate exports: the opener already loaded above names the key function it calls.
    if (!reader) {
        const maxExports = 48;
        const maxSource = 4096;
        const values = Object.values(entry);
        const fns = [];
        const count = Math.min(values.length, maxExports);
        for (let i = 0; i < count; i++) {
            if (typeof values[i] === "function") fns.push(values[i]);
        }
        const sourceOf = (fn) => {
            let text;
            try {
                text = Function.prototype.toString.call(fn);
            } catch {
                return null;
            }
            return typeof text === "string" && text.length <= maxSource ? text : null;
        };
        let openReader = null;
        let readerKey = null;
        let openHits = 0;
        for (const fn of fns) {
            if (fn.length !== 3) continue;
            const src = sourceOf(fn);
            if (!src || !/\.x!==?"string"/.test(src)) continue;
            const names = [];
            const re = /!==([\w$]{1,40})\(\)/g;
            let match;
            while ((match = re.exec(src)) && names.length < 16) names.push(match[1]);
            const keys = [];
            for (const name of names) {
                const key = fns.find((it) => it.length === 0 && it.name === name);
                if (key && !keys.includes(key)) keys.push(key);
            }
            if (keys.length !== 1) continue;
            openHits++;
            openReader = fn;
            readerKey = keys[0];
        }
        const manifests = [];
        for (const fn of fns) {
            if (fn.length !== 5) continue;
            const src = sourceOf(fn);
            if (src && src.includes(".get(") && src.includes(".set(") && src.includes(".catch(")) manifests.push(fn);
        }
        if (openHits === 1 && manifests.length === 1) {
            const fetchManifest = manifests[0];
            reader = {
                openReader: (sealed, chapterId) => openReader(sealed, chapterId, readerKey()),
                fetchManifest,
            };
        }
    }
    if (!reader) throw new Error("Reader module not found");

    const opened = reader.openReader(input.reader, input.chapterId);
    if (!opened) throw new Error("Reader sealed");
    let pages;
    try {
        pages = await reader.fetchManifest(opened, input.chapterId, input.seriesSlug, opened.q);
    } catch (e) {
        if (challenge) Object.assign(e, challenge);
        throw e;
    }
    return pages.map((page) => ({ n: page.n, src: page.src, srcset: page.srcset }));
}

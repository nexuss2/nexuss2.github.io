const phrases = [
    `nexus has been updated! check the changelog {here}`,
    `merry christmas!`,
    `it is currently {time}`,
    `your ip address is {ip}, don't ask how i know 🤫`,
    `your on {hostname}`,
    `idk what to put here`,
    `nexus is a work in progress, so expect bugs!`,
    `yo`,
    `nexus is reaching it's 2nd peak`,
    `psalm 23:1 - the Lord is my shepherd, i lack nothing.`,
    `man said nexus`,
    `most apps and games actually work now`,
    `don't tell your teacher`,
    `press tab to look busy`,
    `this is definitely schoolwork`,
    `nexus loves you`,
    `nexus doesn't sleep`,
    `built different`,
    `certified classroom moment`,
    `no thoughts just games`,
    `lowkey the best site`,
    `highkey the best site`,
    `you again? welcome back`,
    `did you do your homework tho`,
    `go outside after this`,
    `drink some water`,
    `touch grass later`,
    `it's giving productive`,
    `the wifi is trying its best`,
    `blame the wifi`,
    `not a virus i promise`,
    `made with zero sleep`,
    `nexus > everything`,
    `100% organic games`,
    `the bell hasn't rung yet`,
    `your teacher is behind you`,
    `hello from the other side`,
    `skill issue`,
    `gg no re`,
    `nexus never misses`,
    `we're so back`,
    `it's so over (jk)`,
    `one more game`,
    `okay one MORE game`,
    `five more minutes`,
    `nexus is free forever`,
    `no ads* (*some ads)`,
    `powered by vibes`,
    `powered by caffeine`,
    `powered by snacks`,
    `running on hopes and dreams`,
    `this message is random`,
    `you found a splash message`,
    `rare splash message`,
    `super rare splash message`,
    `this one is not rare`,
    `fun fact: you're on nexus`,
    `loading fun...`,
    `loading more fun...`,
    `i'm in your walls (in a nice way)`,
    `search something, i dare you`,
    `type anything, i'll find it`,
    `nexus remembers your settings`,
    `try the themes in settings`,
    `have you tried the music page?`,
    `check out the movies page`,
    `the settings page has a story`,
    `some things are hidden`,
    `look a little closer`,
    `there's a secret somewhere`,
    `cheese rolling is peak`,
    `2048 is harder than it looks`,
    `bitlife decisions be wild`,
    `nexus was here`,
    `your screen looks nice today`,
    `nice cursor`,
    `nice tab cloak`,
    `you blend in perfectly`,
    `classroom? yeah, classroom`,
    `studying hard or hardly studying`,
    `this counts as a break`,
    `brain break approved`,
    `mental health day`,
    `it's always game time somewhere`,
    `ctrl + w if a teacher walks by`,
    `nexus is made with love`,
    `nexus is made by humans`,
    `welcome to the club`,
    `you're cool`,
    `you're really cool`,
    `i like your style`,
    `thanks for using nexus`,
    `tell your friends (quietly)`,
    `shh, it's a secret`,
    `the best things are free`,
    `no account needed`,
    `your saves stay in your browser`,
    `nexus is lightweight (kinda)`,
    `works on chromebooks`,
    `works on your machine probably`,
    `updates every now and then`,
    `join the discord for updates`,
    `suggest a game in the discord`,
    `report broken games with the flag`,
    `we fix stuff eventually`,
    `bug? no, a feature`,
    `plot twist: it works`,
    `no thoughts, head empty`,
    `it's not a phase`,
    `also try minecraft`,
    `everything is fine`,
    `it's a good day to play`
];

const paragraph = document.getElementById('randomText');

let userIP = null;
let flipped = false;
let currentPhrase = null;

function setFlip(state) {
    flipped = state;
    const rotation = flipped ? "180deg" : "0deg";
    ["transform", "-ms-transform", "-webkit-transform", "-o-transform", "-moz-transform"]
    .forEach(prefix => {
        document.body.style[prefix] = `rotate(${rotation})`;
    });
}

function resetFlip() {
    if (flipped) setFlip(false);
}

function getRandomPhrase() {
    if (phrases.length === 1) return phrases[0];
    let phrase;
    let attempts = 0;
    do {
        phrase = phrases[Math.floor(Math.random() * phrases.length)];
        attempts++;
        if (attempts > 10) break;
    } while (phrase === currentPhrase);
    return phrase;
}

// the ip is only looked up when the ip message is picked, and gives up after 3 seconds
async function getIP() {
    if (userIP) return userIP;

    const controller = window.AbortController ? new AbortController() : null;
    const timer = setTimeout(function () {
        if (controller) controller.abort();
    }, 3000);

    try {
        const res = await fetch('https://api.ipify.org?format=json', controller ? { signal: controller.signal } : {});
        const data = await res.json();
        userIP = data.ip;
        console.log("internet protocol fetched:", userIP);
    }
    catch (e) {
        console.error("Failed to get IP", e);
    }
    finally {
        clearTimeout(timer);
    }

    return userIP;
}

// the weather where you are, for the clock message ("7° and cloudy in london").
// your rough location comes from your ip (geojs), the weather from open-meteo - both free, no key.
// saved for 30 minutes so it isn't looked up every time.
const WEATHER_KEY = "nexusWeather";
const WEATHER_WORDS = [
    [0, "clear"], [1, "mostly clear"], [2, "partly cloudy"], [3, "cloudy"], [48, "foggy"],
    [57, "drizzly"], [67, "rainy"], [77, "snowy"], [82, "showery"], [86, "snowy"], [99, "stormy"]
];

function weatherWord(code) {
    for (const [max, word] of WEATHER_WORDS) {
        if (code <= max) return word;
    }
    return "";
}

async function getWeather() {
    try {
        const saved = JSON.parse(localStorage.getItem(WEATHER_KEY) || "null");
        if (saved && Date.now() - saved.time < 30 * 60 * 1000) return saved.text;
    } catch (e) {}

    const controller = window.AbortController ? new AbortController() : null;
    const timer = setTimeout(function () {
        if (controller) controller.abort();
    }, 4000);
    const options = controller ? { signal: controller.signal } : {};

    try {
        const place = await (await fetch("https://get.geojs.io/v1/ip/geo.json", options)).json();
        const lat = Number(place.latitude);
        const lon = Number(place.longitude);
        if (!isFinite(lat) || !isFinite(lon)) return null;
        const data = await (await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(2) +
            "&longitude=" + lon.toFixed(2) + "&current=temperature_2m,weather_code", options)).json();
        const temp = Math.round(data.current.temperature_2m);
        const word = weatherWord(data.current.weather_code);
        const city = (place.city || "").toLowerCase();
        const text = temp + "°" + (word ? " and " + word : "") + (city ? " in " + city : "");
        try {
            localStorage.setItem(WEATHER_KEY, JSON.stringify({ text: text, time: Date.now() }));
        } catch (e) {}
        return text;
    }
    catch (e) {
        return null;
    }
    finally {
        clearTimeout(timer);
    }
}

async function changeText() {
    let randomPhrase = getRandomPhrase();
    currentPhrase = randomPhrase;

    if (typeof randomPhrase === "string") {
        if (randomPhrase.includes("{ip}")) {
            randomPhrase = randomPhrase.replaceAll("{ip}", (await getIP()) || "fetch error");
        }

        if (randomPhrase.includes("{hostname}")) {
            randomPhrase = randomPhrase.replaceAll("{hostname}", location.hostname);
        }

        if (randomPhrase.includes("{time}")) {
            const now = new Date();
            const timeString = now.toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit'
            });
            const weather = await getWeather();
            randomPhrase = randomPhrase.replace("{time}", timeString + (weather ? " · " + weather : ""));
        }

        if (randomPhrase.includes("{battery}")) {
            try {
                const battery = await navigator.getBattery();
                const batteryPercent = Math.round(battery.level * 100) + "%";
                randomPhrase = randomPhrase.replace("{battery}", batteryPercent);
            }
            catch (e) {
                randomPhrase = randomPhrase.replace("{battery}", ", actually i dont know what it is.");
                console.error("Battery info not available", e);
            }
        }

        if (randomPhrase.includes("{here}")) {
            randomPhrase = randomPhrase.replace(
                "{here}",
                `<a href="/storage/text/changelog.txt" target="_blank" style="color: lightblue; text-decoration: underline; cursor: pointer;">here</a>`
            );
            paragraph.innerHTML = randomPhrase;
        } else {
            paragraph.textContent = randomPhrase;
        }

        if (randomPhrase === "uʍop ǝpᴉsdn ɯᴉ ʻɥɐǝʎ") {
            setFlip(true);
        } else {
            resetFlip();
        }
    }
    else if (randomPhrase.type === "image") {
        paragraph.innerHTML = `<img src="${randomPhrase.src}" alt="Splash Image" style="max-width: ${randomPhrase.width}; height: auto;">`;
        resetFlip();
    }
    else if (randomPhrase.type === "video") {
        paragraph.innerHTML = `<video ${randomPhrase.other || ''} autoplay style="max-width: ${randomPhrase.width}; height: auto;" muted>
            <source src="${randomPhrase.src}" type="video/mp4">
        </video>`;
        resetFlip();
    }
}

// show a message straight away - this script loads after #randomText, so it's already there.
// (it used to wait for the whole page, ads included, plus the ip lookup before showing anything)
changeText();
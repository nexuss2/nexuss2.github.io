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
    `most apps and games actually work now`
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
            randomPhrase = randomPhrase.replace("{time}", timeString);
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
const API_KEY = "22e40eda03c997570e3dbc0c3a30edbc";
const API_URL = "https://api.themoviedb.org/3";
const IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w500";

const searchInput = document.querySelector("#search");
const searchForm = document.querySelector(".search-bar-container");
const movieGrid = document.querySelector("#movie-grid");
const movieStatus = document.querySelector(".music-status");
const popularButton = document.querySelector("#show-popular");
let request;
let searchTimer;

async function loadMovies(query = "") {
  clearTimeout(searchTimer);
  request?.abort();
  const current = new AbortController();
  request = current;
  popularButton.classList.toggle("is-active", !query);
  popularButton.setAttribute("aria-pressed", String(!query));
  movieStatus.textContent = query ? "searching…" : "loading popular movies…";

  const path = query ? "search/movie" : "movie/popular";
  const params = new URLSearchParams({api_key: API_KEY});
  if (query) params.set("query", query);

  try {
    const response = await fetch(API_URL + "/" + path + "?" + params, {signal: current.signal});
    if (!response.ok) throw Error("Could not load movies");
    const {results} = await response.json();
    if (current.signal.aborted) return;
    const movies = results.filter(movie => !movie.adult);
    movieGrid.replaceChildren(...(query ? movies : movies.slice(0, 12)).map(movieCard));
    movieStatus.textContent = movies.length ? "" : "no movies found";
  } catch {
    if (!current.signal.aborted) movieStatus.textContent = "couldn’t load movies. try again.";
  }
}

function movieCard(movie) {
  const card = document.createElement("a");
  card.className = "song-card";
  const movieUrl = "https://www.vidlink.pro/movie/" + encodeURIComponent(movie.id) + "?autoplay=false";
  card.href = "/scramjet/index.html?embed=1#" + encodeURIComponent(movieUrl);
  const art = document.createElement("div");
  art.className = "song-art";
  const imagePath = movie.backdrop_path || movie.poster_path;
  if (imagePath) {
    const image = document.createElement("img");
    image.src = IMAGE_BASE_URL + imagePath;
    image.alt = "";
    image.loading = "lazy";
    art.append(image);
  }
  const title = document.createElement("span");
  title.className = "song-name";
  title.textContent = movie.title;
  const year = document.createElement("span");
  year.className = "song-artist";
  year.textContent = movie.release_date?.slice(0, 4) || "";
  card.append(art, title, year);
  return card;
}

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  request?.abort();
  searchTimer = setTimeout(() => loadMovies(searchInput.value.trim()), 300);
});
searchForm.addEventListener("submit", event => {
  event.preventDefault();
  loadMovies(searchInput.value.trim());
});
popularButton.addEventListener("click", () => {
  searchInput.value = "";
  loadMovies();
});
loadMovies();

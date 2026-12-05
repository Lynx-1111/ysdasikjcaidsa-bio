# profil discord card for your web

use it if u want

a discord profile card (popout + full profile) as a single static page. no build step, just html, css and js.

## preview

open `index.html` or the github pages link of this repo.

## use it on your own site

put it in an iframe:

```html
<iframe src="https://YOUR-USERNAME.github.io/discord/" style="border:0;width:100%;height:100%" allowtransparency="true"></iframe>
```

or just fork this repo, turn on github pages (settings > pages > deploy from a branch > main / root) and use the link.

## make it yours

everything is in `index.html`:

- `DISCORD_ID` : your discord user id. live presence (online status, playing, spotify) comes from lanyard, so join the lanyard server first or it will not connect.
- `BADGES` : the badge list
- `WISHLIST` : wishlist items
- `FRIENDS` : friends tab
- `assets/avatar.webp`, `assets/deco.png` : your avatar and avatar decoration
- `assets/games/`, `assets/activity/` : game and activity art

## run locally

```
python -m http.server 8000
```

then open http://localhost:8000

## notes

- `assets/badges/*` and `assets/fonts/pricedown.ttf` are not included, so the big badge detail view will be empty until you add them.
- discord assets and names belong to discord. this is a fan made clone for personal use.

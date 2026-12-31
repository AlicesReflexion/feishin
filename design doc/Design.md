Feishin Walnut is a redesign of Feishin centered around music discovery and exploration. Whenever possible, pieces of music are placed in *context*. An individual track is (usually) part of an album. An album exists as part of an artist's discography, as part of an artistic movement, responding and building upon genre conventions. Exploring, subverting, building upon, or rejecting genre conventions. Feishin should surface these details whenever possible.

Feishin Walnut has little interest in constantly regurgitating old favorites and playing what the listening is already familiar with. The goal is to aid in understanding a broad and varied music collection, and in expanding that collection to be more comprehensive. While options like "most played," "recently played," and "favorites" are *available*, they are not the *default* way of browsing the library. 

Some examples of ways this is implemented in practice:

* The track view, by default, creates a shuffled playlist of tracks, but the shuffle is not random, rather, each subsequent track relates to the track in some way, for example, "this track uses a sample from this one," and this information is directly shown to the user, on a timeline to get a sense of what the tracks share, and where they exist in time.
* The home view is album-first, and, while it shows five recently played albums, a significant portion is dedicated to recently added releases (presumably unfamiliar to the user) and random releases
* The album detail view very prominently displays album notes. That means a statement from the artist themselves, a review, an interview, or just the Wikipedia description. Text that exists to enhance the user's understanding of that album. It also features links to external resources like Album of the Year, Last.fm, and RateYourMusic, where real discussion about that album happens.

Feishin Walnut assumes the user's music collection is well-tagged:

* Every (or nearly every) album has been tagged to match Musicbrainz, including a MBID for lookup as necessary
* Long descriptions (7 paragraphs, sometimes more) are available for most albums
* Song relation information (X is a cover of Y, A samples B, etc) are served by a custom Gonic fork that gets that from Musicbrainz and Genius
* That same Gonic fork can provide genre and descriptor information, in a way that matches the tree structure of RateYourMusic, and may contain multiple genres. For example, rather than merely "dance," and album might be tagged "dance -> dance-pop -> freestyle -> latin freestyle" and "dance -> dance-pop -> bubblegum dance," along with descriptors like "atmosphere -> hypnotic" and "mood -> playful"

Feishin Walnut is designed to feel sophisticated, minimalist, and highly legible, while simultaneously having a subtle handmade and human quality. The goal is to evoke the *feeling* of an upscale record store or bookshop, or putting on a vinyl record, lighting a candle, and getting under some warm covers, without resorting to gaudy skeuomorphisms. One common metaphor used throughout is the idea of printed liner notes, and handwritten personal notes on top. For example, the album detail view is inspired by a gatefold, with printed serif notes, and certain details like track lengths, release year, favorite status, etc giving it a bit of handwritten flair.

Some design references:

![[Pasted image 20261231162507.png]]the Microsoft Zune desktop app

![[Pasted image 20261231162826.png]]![[Pasted image 20261231162936.png]]![[Pasted image 20261231163027.png]]Claude (for its slightly "handmade"-feeling iconography)

![[Pasted image 20261231163258.png]]Cider

![[Pasted image 20261231163431.png]]
Apple Music

Feishin Walnut uses primarily warm, dark browns, complemented by orange/coral colors. That includes

*  #1B130F
*  #201713
* #EF8172
* #34201B

Its fonts are
* Sans serif, for UI elements: IBM Plex Sans + IBM Plex Sans JP
* Serif, most type: EB Garamod + Shippori Mincho
* Handwritten: Rangai

In order to intrudce a genuine sense of handmade variety, many UI elements have several variants that cycled through randomly, for example the underline on a currently playing track, the favorites heart, or the motion for the album flight animation. 
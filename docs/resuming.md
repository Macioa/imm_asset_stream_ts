# Resuming

A paused download keeps the bytes it has. To continue, the library:

1. asks for a new grant for the same version of the file, which checks access again and replaces an expired token
2. asks for the rest, with `Range: bytes=<loaded>-` and `If-Match: <etag>`

| Answer | What happens |
|---|---|
| 206 from the right byte | Continues |
| 206 from another byte, or with another total size | Starts over |
| 206 whose `Content-Range` the browser can't read | Starts over, and says so in the console. [Fix its CORS rules](grants_and_edge.md#files-on-another-domain) |
| 200 | The range was ignored. Reads this answer from the start |
| 409 or 412 | The file changed. Gets the current version from the start |
| 416 | Done if every byte is there, otherwise starts over |
| 401 or 403 from the file's address | Tries one new grant, then fails |
| 401, 403 or 404 on the grant | Fails |
| 408, 425, 429, 5xx or no connection | Waits, keeps its bytes and lets others run |

A file is done only when its size matches the grant, and it never mixes two versions.

When a grant says `resumable: false`, a paused download starts from zero.

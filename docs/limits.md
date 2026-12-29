# Limits

| Limit | Effect |
|---|---|
| Browsers open about 6 HTTP/1.1 connections to a host, and S3 uses HTTP/1.1 | Straight from S3, about 6 of 10 downloads run at once. Over HTTP/2, from the edge, a CDN or your server, all 10 do |
| Browsers use HTTP/2 only over HTTPS | `http://localhost` has the limit of 6 too |
| Unfinished files are in memory | Many large paused files add up |
| Unfinished files are lost on reload | They start again. Finished ones can be [kept](stores.md) |
| Compressed files can't be resumed | Browsers count unpacked bytes. The server says so with `resumable: false` |

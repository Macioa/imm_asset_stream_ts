# Errors

A failed `request` rejects with an error that has a `code`, and a `status` when a server answered.

| Code | Meaning |
|---|---|
| `unauthenticated` | The grant was refused with 401: nobody is signed in |
| `not_found` | The grant was refused with 404: the file is missing, or not for this person |
| `forbidden` | The grant was refused with 403, or the file's address refused two grants in a row |
| `revision_gone` | The server answered 409 even for the current version |
| `http` | Another error status |
| `network` | No connection after every retry |
| `size_mismatch` | The file doesn't match the grant, or kept changing |
| `invalid_grant` | The server's answer misses a field |
| `invalid_priority`, `invalid_option` | A wrong argument |
| `cancelled` | `cancel` or `clear` was called |

Requesting a failed file again starts it again.

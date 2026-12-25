package handler

import (
	"net/http"

	"github.com/devground-labs/noburnout/counter"
)

// Plays serves GET and POST /api/plays.
func Plays(w http.ResponseWriter, r *http.Request) {
	counter.ServePlays(w, r, counter.Client())
}

package handler

import (
	"net/http"

	"github.com/devground-labs/noburnout/counter"
)

// Live serves GET and POST /api/live.
func Live(w http.ResponseWriter, r *http.Request) {
	counter.ServeLive(w, r, counter.Client())
}

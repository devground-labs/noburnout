package handler

import (
	"net/http"

	"github.com/devground-labs/noburnout/arcade"
	"github.com/devground-labs/noburnout/counter"
)

// Scores serves /api/scores.
func Scores(w http.ResponseWriter, r *http.Request) {
	arcade.Scores(w, r, counter.Client())
}

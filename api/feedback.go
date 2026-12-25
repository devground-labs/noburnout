package handler

import (
	"net/http"

	"github.com/devground-labs/noburnout/arcade"
	"github.com/devground-labs/noburnout/counter"
)

// Feedback serves /api/feedback.
func Feedback(w http.ResponseWriter, r *http.Request) {
	arcade.Feedback(w, r, counter.Client())
}

package handler

import (
	"net/http"

	"github.com/devground-labs/noburnout/arcade"
	"github.com/devground-labs/noburnout/counter"
)

// Chat serves /api/chat.
func Chat(w http.ResponseWriter, r *http.Request) {
	arcade.Chat(w, r, counter.Client())
}

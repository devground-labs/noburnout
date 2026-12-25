package handler

import (
	"net/http"

	"github.com/devground-labs/noburnout/arcade"
	"github.com/devground-labs/noburnout/counter"
)

// Account serves /api/account.
func Account(w http.ResponseWriter, r *http.Request) {
	arcade.Account(w, r, counter.Client())
}

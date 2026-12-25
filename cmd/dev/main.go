// Command dev serves the API (visitor counter, accounts, leaderboards, feedback) locally on :8787
// so `npm run dev` (which proxies /api here) works without the Vercel CLI.
//
//	go run ./cmd/dev
//
// It uses the Redis on localhost:6379 unless REDIS_URL is set.
package main

import (
	"log"
	"net/http"
	"os"

	handler "github.com/devground-labs/noburnout/api"
)

func main() {
	if os.Getenv("REDIS_URL") == "" {
		os.Setenv("REDIS_URL", "redis://localhost:6379")
		log.Println("REDIS_URL not set, using redis://localhost:6379")
	}
	http.HandleFunc("/api/visitors", handler.Handler)
	http.HandleFunc("/api/account", handler.Account)
	http.HandleFunc("/api/scores", handler.Scores)
	http.HandleFunc("/api/feedback", handler.Feedback)
	log.Println("API dev server on http://localhost:8787")
	log.Fatal(http.ListenAndServe("localhost:8787", nil))
}

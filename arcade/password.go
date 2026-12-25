package arcade

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Argon2id settings from the OWASP password storage guidance (19 MiB, 2 passes).
const (
	argonTime   = 2
	argonKeyLen = 32
)

var argonMemory uint32 = 19 * 1024 // KiB; tests use less

// hashSlots bounds memory and CPU when many people sign in at once.
var hashSlots = make(chan struct{}, 4)

func derive(ctx context.Context, password string, salt []byte, time, memory uint32) ([]byte, error) {
	select {
	case hashSlots <- struct{}{}:
		defer func() { <-hashSlots }()
		return argon2.IDKey([]byte(password), salt, time, memory, 1, argonKeyLen), nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func hashPassword(ctx context.Context, password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := derive(ctx, password, salt, argonTime, argonMemory)
	if err != nil {
		return "", err
	}
	b64 := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf("argon2id:%d:%d:%s:%s", argonTime, argonMemory, b64(salt), b64(key)), nil
}

// decoyHash is checked when the username does not exist, so both cases take equally long.
func decoyHash() string {
	b64 := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf("argon2id:%d:%d:%s:%s", argonTime, argonMemory, b64(make([]byte, 16)), b64(make([]byte, argonKeyLen)))
}

func checkPassword(ctx context.Context, password, stored string) (bool, error) {
	exists := stored != ""
	if !exists {
		stored = decoyHash()
	}
	parts := strings.Split(stored, ":")
	if len(parts) != 5 || parts[0] != "argon2id" {
		return false, fmt.Errorf("unknown password format")
	}
	var time, memory uint32
	if _, err := fmt.Sscanf(parts[1]+" "+parts[2], "%d %d", &time, &memory); err != nil {
		return false, err
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[3])
	if err != nil {
		return false, err
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false, err
	}
	got, err := derive(ctx, password, salt, time, memory)
	if err != nil {
		return false, err
	}
	return subtle.ConstantTimeCompare(got, want) == 1 && exists, nil
}

// Passwords long enough to pass the length rule but tried first by every attacker.
const commonPasswords = "12345678,123456789,1234567890,11111111,00000000,87654321,password,password1,password12," +
	"password123,passw0rd,p@ssw0rd,qwertyui,qwertyuiop,qwerty123,1q2w3e4r,1qaz2wsx,iloveyou,sunshine,princess," +
	"football,baseball,superman,letmein1,welcome1,welcome123,admin123,abcd1234,abc12345,trustno1,noburnout"

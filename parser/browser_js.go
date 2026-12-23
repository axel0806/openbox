package main

import (
	"bufio"
	"compress/bzip2"
	"compress/gzip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"syscall/js"

	"github.com/klauspost/compress/zstd"
)

type stream struct{}

func (stream) Read(buf []byte) (int, error) {
	if len(buf) == 0 {
		return 0, nil
	}
	chunk := js.Global().Call("readDemo", len(buf))
	n := js.CopyBytesToGo(buf, chunk)
	if n == 0 {
		return 0, io.EOF
	}
	return n, nil
}
func init() {
	browserRun = func() {
		fail := func(message string) { js.Global().Call("demoError", message) }
		defer func() {
			if r := recover(); r != nil {
				fail(fmt.Sprint(r))
			}
		}()
		var raw io.Reader = stream{}
		name := strings.ToLower(js.Global().Get("demoName").String())
		switch {
		case strings.HasSuffix(name, ".bz2"):
			raw = bzip2.NewReader(raw)
		case strings.HasSuffix(name, ".gz"):
			r, err := gzip.NewReader(raw)
			if err != nil {
				fail("Invalid gzip recording")
				return
			}
			defer r.Close()
			raw = r
		case strings.HasSuffix(name, ".zst"):
			r, err := zstd.NewReader(raw, zstd.WithDecoderConcurrency(1), zstd.WithDecoderMaxMemory(128<<20))
			if err != nil {
				fail(err.Error())
				return
			}
			defer r.Close()
			raw = r
		}
		limit := &io.LimitedReader{R: raw, N: maxDemo + 1}
		recording := bufio.NewReader(limit)
		if magic, err := recording.Peek(8); err != nil || string(magic) != "PBDEMS2\x00" {
			fail("Invalid CS2 demo header. Choose a single recording, not an archive.")
			return
		}
		digest := sha256.New()
		input := io.TeeReader(recording, digest)
		m, err := parseDemo(input)
		if err != nil {
			fail(err.Error())
			return
		}
		if len(m.Rounds) == 0 {
			fail("No complete rounds in this recording")
			return
		}
		if _, err = io.Copy(io.Discard, input); err != nil {
			fail(err.Error())
			return
		}
		if limit.N == 0 {
			fail("Expanded demo exceeds 2 GiB.")
			return
		}
		for _, round := range m.Rounds {
			data, err := json.Marshal(round)
			if err != nil {
				fail(err.Error())
				return
			}
			dest := js.Global().Get("Uint8Array").New(len(data))
			js.CopyBytesToJS(dest, data)
			js.Global().Call("demoRound", dest)
		}
		js.Global().Call("demoDone", m.Map, m.VoiceSkipped, fmt.Sprintf("%x", digest.Sum(nil)))
	}
}

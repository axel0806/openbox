package main

import (
	"archive/tar"
	"archive/zip"
	"compress/bzip2"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"

	rar "github.com/nwaples/rardecode/v2"
)

const maxDemo int64 = 2 << 30
const maxArchive int64 = 4 << 30

type extraction struct {
	dir   string
	names []string
	bytes int64
}

// Archive paths never become filesystem paths. The caller supplies a private
// staging directory and only numbered regular files can be created in it.
func (a *extraction) read(name string, size int64, src io.Reader) error {
	if size < 0 || size > maxArchive-a.bytes {
		return errors.New("Archive exceeds 4 GB expanded")
	}
	a.bytes += size
	name = path.Base(strings.ReplaceAll(name, "\\", "/"))
	if strings.HasPrefix(name, "._") || !strings.HasSuffix(strings.ToLower(name), ".dem") {
		return nil
	}
	if len(a.names) >= 64 || size > maxDemo {
		return errors.New("Limit is 64 demos and 2 GB per demo")
	}
	var head [8]byte
	if _, err := io.ReadFull(src, head[:]); err != nil || string(head[:]) != "PBDEMS2\x00" {
		return errors.New("This is not a CS2 .dem recording.")
	}
	dst, err := os.OpenFile(filepath.Join(a.dir, fmt.Sprint(len(a.names))), os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer dst.Close()
	if _, err = dst.Write(head[:]); err != nil {
		return err
	}
	n, err := io.Copy(dst, io.LimitReader(src, size-7))
	if err != nil {
		return err
	}
	if n+8 != size {
		return errors.New("Truncated or invalid demo in archive")
	}
	a.names = append(a.names, name)
	return nil
}
func extract(file, dir, name string) error {
	f, err := os.Open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	a := extraction{dir: dir}
	switch strings.ToLower(filepath.Ext(name)) {
	case ".zip":
		stat, err := f.Stat()
		if err != nil {
			return err
		}
		z, err := zip.NewReader(f, stat.Size())
		if err != nil {
			return err
		}
		for _, entry := range z.File {
			if !entry.Mode().IsRegular() {
				continue
			}
			if entry.Flags&1 != 0 {
				return errors.New("Password-protected ZIP files are unsupported")
			}
			if !strings.HasSuffix(strings.ToLower(entry.Name), ".dem") {
				continue
			}
			src, err := entry.Open()
			if err != nil {
				return err
			}
			err = a.read(entry.Name, int64(entry.UncompressedSize64), src)
			src.Close()
			if err != nil {
				return err
			}
		}
	case ".bz2":
		src := bzip2.NewReader(f)
		var head [8]byte
		if _, err = io.ReadFull(src, head[:]); err != nil || string(head[:]) != "PBDEMS2\x00" {
			return errors.New("This is not a CS2 .dem recording.")
		}
		dst, err := os.OpenFile(filepath.Join(dir, "0"), os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if err != nil {
			return err
		}
		defer dst.Close()
		if _, err = dst.Write(head[:]); err != nil {
			return err
		}
		n, err := io.Copy(dst, io.LimitReader(src, maxDemo-7))
		if err != nil {
			return err
		}
		if n+8 > maxDemo {
			return errors.New("Demo exceeds 2 GB")
		}
		name = strings.TrimSuffix(name, filepath.Ext(name))
		if !strings.HasSuffix(strings.ToLower(name), ".dem") {
			name += ".dem"
		}
		a.names = append(a.names, name)
	case ".rar":
		rr, err := rar.NewReader(f, rar.MaxDictionarySize(256<<20))
		if err != nil {
			return err
		}
		for {
			h, err := rr.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				return err
			}
			if h.IsDir || h.LinkType != 0 || !h.Mode().IsRegular() {
				continue
			}
			if h.Encrypted || h.HeaderEncrypted {
				return errors.New("Password-protected RAR files are unsupported")
			}
			if err = a.read(h.Name, h.UnPackedSize, rr); err != nil {
				return err
			}
		}
	default:
		var head [8]byte
		if _, err = io.ReadFull(f, head[:]); err != nil {
			return errors.New("This is not a CS2 .dem recording.")
		}
		if _, err = f.Seek(0, 0); err != nil {
			return err
		}
		if string(head[:]) == "PBDEMS2\x00" {
			name = name[:len(name)-4]
			if !strings.HasSuffix(strings.ToLower(name), ".dem") {
				name += ".dem"
			}
			if err = f.Close(); err != nil {
				return err
			}
			if err = os.Rename(file, filepath.Join(dir, "0")); err != nil {
				return err
			}
			a.names = append(a.names, name)
		} else {
			if strings.HasSuffix(strings.ToLower(name), ".dem.zst") {
				return errors.New("This is not a CS2 .dem recording.")
			}
			tr := tar.NewReader(f)
			for {
				h, err := tr.Next()
				if err == io.EOF {
					break
				}
				if err != nil {
					return err
				}
				if h.Typeflag != tar.TypeReg {
					continue
				}
				if err = a.read(h.Name, h.Size, tr); err != nil {
					return err
				}
			}
		}
	}
	if len(a.names) == 0 {
		return errors.New("No .dem files found in archive")
	}
	return json.NewEncoder(os.Stdout).Encode(a.names)
}

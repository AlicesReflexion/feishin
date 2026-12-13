-- Check the demuxed track before audio initialization, including gapless advances.
-- File-local af overrides would also roll back live EQ edits on the next track.
local attached = nil

local function stereo_flac()
    local found = false
    for _, track in ipairs(mp.get_property_native("track-list", {})) do
        if track.type == "audio" then
            if found or track.codec ~= "flac" or track["demux-channel-count"] ~= 2 then
                return false
            end
            found = true
        end
    end
    return found
end

mp.add_hook("on_preloaded", 50, function()
    local filter = mp.get_property_native("user-data/feishin-spectrum", "")
    local wanted = filter ~= "" and stereo_flac()
    if attached and not wanted then
        mp.commandv("af", "remove", "@feishin_spectrum")
        attached = nil
    elseif wanted and not attached then
        if mp.commandv("af", "add", filter) then
            attached = filter
        end
    end
end)

-- Feishin replaces the entire af list when applying a preset.
mp.register_script_message("set-eq", function(filters)
    if attached then
        filters = filters == "" and attached or filters .. "," .. attached
    end
    mp.set_property("af", filters)
end)
